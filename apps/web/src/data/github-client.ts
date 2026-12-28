// T015: the PWA's only network dependency. Reads files and writes one commit per sync (R13).
import {
  isWildcard,
  normalise,
  wildcardSearchTerm,
  wildcardToRegExp,
  type Repository,
  type RunJob,
} from '@repo-digest/domain';

const API = 'https://api.github.com';
const BRANCH = 'main';

export class AccessError extends Error {
  constructor(message = 'Access expired or revoked') {
    super(message);
    this.name = 'AccessError';
  }
}

export class RefMovedError extends Error {
  constructor() {
    super('The data repo changed during sync');
    this.name = 'RefMovedError';
  }
}

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}

export interface FileWrite {
  path: string;
  content: string;
}

export interface TopicHit {
  name: string;
  description: string | null;
}

export const DATA_REPO = import.meta.env.VITE_DATA_REPO;

export class DataRepoClient {
  constructor(
    private readonly token: string,
    private readonly repo: string = DATA_REPO,
  ) {}

  /** Throws AccessError for a bad token, GitHubError(404) when the token can't see the repo. */
  async checkAccess(): Promise<void> {
    await this.json<unknown>(`/repos/${this.repo}`);
  }

  /** GitHub topics matching a query, most relevant first. GitHub has no "list all topics" endpoint. */
  async searchTopics(query: string, signal?: AbortSignal): Promise<TopicHit[]> {
    const q = encodeURIComponent(query.trim());
    const body = await this.publicJson<{
      items: { name: string; short_description: string | null }[];
    }>(`/search/topics?q=${q}&per_page=15`, { signal });
    return body.items.map((t) => ({
      name: t.name,
      description: t.short_description,
    }));
  }

  /** True when at least one public repo carries this exact topic (so the tag can ever match). */
  async topicExists(topic: string, signal?: AbortSignal): Promise<boolean> {
    if (isWildcard(topic)) {
      const re = wildcardToRegExp(topic);
      const hits = await this.searchTopics(wildcardSearchTerm(topic), signal);
      return hits.some((h) => re.test(normalise(h.name)));
    }
    const q = encodeURIComponent(`topic:${topic}`);
    const body = await this.publicJson<{ total_count: number }>(
      `/search/repositories?q=${q}&per_page=1`,
      { signal },
    );
    return body.total_count > 0;
  }

  /**
   * A public repo by owner/name, following renames. Null when there is none, or when it is private: the pipeline
   * can't refresh a private repo's stars. Its dependencies stay empty, since only the pipeline reads manifests.
   */
  async findPublicRepo(
    nameWithOwner: string,
    signal?: AbortSignal,
  ): Promise<Repository | null> {
    try {
      const r = await this.publicJson<{
        id: number;
        node_id: string;
        full_name: string;
        description: string | null;
        language: string | null;
        topics?: string[];
        archived: boolean;
        private: boolean;
        stargazers_count: number;
      }>(`/repos/${nameWithOwner}`, { signal });
      if (r.private) return null;
      return {
        id: r.id,
        nodeId: r.node_id,
        nameWithOwner: r.full_name,
        description: r.description,
        primaryLanguage: r.language,
        topics: r.topics ?? [],
        dependencies: [],
        isArchived: r.archived,
        stars: r.stargazers_count,
      };
    } catch (error) {
      // 451: taken down for legal reasons
      if (
        error instanceof GitHubError &&
        (error.status === 404 || error.status === 451)
      )
        return null;
      throw error;
    }
  }

  /** Raw file text, or null when the file doesn't exist yet. */
  async readFile(path: string): Promise<string | null> {
    const res = await this.request(
      `/repos/${this.repo}/contents/${path}?ref=${BRANCH}`,
      {
        headers: { accept: 'application/vnd.github.raw+json' },
      },
    );
    if (res.status === 404) return null;
    await assertOk(res);
    return res.text();
  }

  /** Raw file bytes (for binary files), or null when the file doesn't exist. */
  async readFileBytes(path: string): Promise<Blob | null> {
    const res = await this.request(
      `/repos/${this.repo}/contents/${path}?ref=${BRANCH}`,
      { headers: { accept: 'application/vnd.github.raw+json' } },
    );
    if (res.status === 404) return null;
    await assertOk(res);
    return res.blob();
  }

  /**
   * Like readFile, but conditional: 'unchanged' when the file still matches `etag`.
   * A 304 doesn't count against the rate limit, so this is cheap to call on every sync.
   */
  async readFileIfChanged(
    path: string,
    etag: string | null,
  ): Promise<{ text: string; etag: string | null } | 'unchanged' | null> {
    const res = await this.request(
      `/repos/${this.repo}/contents/${path}?ref=${BRANCH}`,
      {
        headers: {
          accept: 'application/vnd.github.raw+json',
          ...(etag ? { 'if-none-match': etag } : {}),
        },
      },
    );
    if (res.status === 304) return 'unchanged';
    if (res.status === 404) return null;
    await assertOk(res);
    return { text: await res.text(), etag: res.headers.get('etag') };
  }

  /** One commit containing every file (Git Data API). Throws RefMovedError if main moved meanwhile. */
  async commitFiles(
    files: readonly FileWrite[],
    message: string,
  ): Promise<void> {
    if (files.length === 0) return;
    const ref = await this.json<{ object: { sha: string } }>(
      `/repos/${this.repo}/git/ref/heads/${BRANCH}`,
    ).catch((error: unknown) => {
      if (
        error instanceof GitHubError &&
        (error.status === 404 || error.status === 409)
      ) {
        throw new GitHubError(
          error.status,
          'The data repo has no main branch yet. Add a README to it first.',
        );
      }
      throw error;
    });
    const parent = await this.json<{ tree: { sha: string } }>(
      `/repos/${this.repo}/git/commits/${ref.object.sha}`,
    );
    const tree = await this.json<{ sha: string }>(
      `/repos/${this.repo}/git/trees`,
      {
        method: 'POST',
        body: JSON.stringify({
          base_tree: parent.tree.sha,
          tree: files.map((f) => ({
            path: f.path,
            mode: '100644',
            type: 'blob',
            content: f.content,
          })),
        }),
      },
    );
    const commit = await this.json<{ sha: string }>(
      `/repos/${this.repo}/git/commits`,
      {
        method: 'POST',
        body: JSON.stringify({
          message,
          tree: tree.sha,
          parents: [ref.object.sha],
        }),
      },
    );
    const res = await this.request(
      `/repos/${this.repo}/git/refs/heads/${BRANCH}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ sha: commit.sha, force: false }),
      },
    );
    if (res.status === 422) throw new RefMovedError();
    await assertOk(res);
  }

  async dispatchWorkflow(
    workflow: string,
    inputs: Record<string, string> = {},
  ): Promise<void> {
    const res = await this.request(
      `/repos/${this.repo}/actions/workflows/${workflow}/dispatches`,
      {
        method: 'POST',
        body: JSON.stringify({ ref: BRANCH, inputs }),
      },
    );
    await assertOk(res);
  }

  /** Start a workflow that takes inputs. Returns the id of its run, or null when GitHub does not tell. */
  async startWorkflow(
    workflow: string,
    inputs: Record<string, string>,
  ): Promise<number | null> {
    const res = await this.request(
      `/repos/${this.repo}/actions/workflows/${workflow}/dispatches`,
      {
        method: 'POST',
        body: JSON.stringify({ ref: BRANCH, inputs, return_run_details: true }),
      },
    );
    await assertOk(res);
    const body = (await res.json().catch(() => null)) as {
      workflow_run_id?: number;
    } | null;
    return body?.workflow_run_id ?? null;
  }

  /** How a workflow run ended, e.g. "success" or "failure". Null while it is queued or running. */
  async runConclusion(runId: number): Promise<string | null> {
    const run = await this.json<{ conclusion: string | null }>(
      `/repos/${this.repo}/actions/runs/${runId}`,
    );
    return run.conclusion;
  }

  /** The jobs of a workflow run with their steps, to tell how far it is. */
  async runJobs(runId: number): Promise<RunJob[]> {
    const body = await this.json<{ jobs: RunJob[] }>(
      `/repos/${this.repo}/actions/runs/${runId}/jobs`,
    );
    return body.jobs;
  }

  /** True when the workflow has a queued or in-progress run (R2). */
  async hasActiveRun(workflow: string): Promise<boolean> {
    for (const status of ['queued', 'in_progress']) {
      const body = await this.json<{ total_count: number }>(
        `/repos/${this.repo}/actions/workflows/${workflow}/runs?status=${status}&per_page=1`,
      );
      if (body.total_count > 0) return true;
    }
    return false;
  }

  /** For public data only: if this token is refused (a repo-scoped fine-grained token can be), retry anonymously. */
  private async publicJson<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<T> {
    try {
      return await this.json<T>(path, init);
    } catch (error) {
      if (!(error instanceof AccessError)) throw error;
      const res = await fetch(`${API}${path}`, {
        ...init,
        cache: 'no-store',
        headers: {
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
        },
      });
      await assertOk(res);
      return (await res.json()) as T;
    }
  }

  private async json<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await this.request(path, init);
    await assertOk(res);
    return (await res.json()) as T; // trust boundary: GitHub's documented response shapes
  }

  private request(path: string, init: RequestInit = {}): Promise<Response> {
    return fetch(`${API}${path}`, {
      ...init,
      cache: 'no-store',
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${this.token}`,
        'x-github-api-version': '2022-11-28',
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...init.headers,
      },
    });
  }
}

async function assertOk(res: Response): Promise<void> {
  if (res.ok) return;
  if (res.status === 401) throw new AccessError();
  if (res.status === 403 && res.headers.get('x-ratelimit-remaining') !== '0')
    throw new AccessError('Token lacks permission');
  const detail = await res.text().catch(() => '');
  throw new GitHubError(
    res.status,
    `GitHub HTTP ${res.status}: ${detail.slice(0, 160)}`,
  );
}
