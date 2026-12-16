// T013: GitHub access for the pipeline. GraphQL for repo metadata (R8), REST for search, README and renames (R3).
import type { Repository } from '@repo-digest/domain';
import {
  cargoDeps,
  goModDeps,
  packageJsonDeps,
  pyprojectDeps,
  requirementsDeps,
} from './manifests.js';

const API = 'https://api.github.com';
const NAME_BATCH = 40;
const NODE_BATCH = 100;
/** GitHub's edge answers 5xx now and then (one 502 once emptied a day's digest): retry those and dropped connections. */
const RETRY_DELAYS_MS = [2_000, 8_000];
const TRANSIENT_STATUS = new Set([500, 502, 503, 504]);
/**
 * Search allows 30 requests a minute, and topic search makes one per tag: when GitHub says a limit is spent,
 * wait for it to reset, as its docs ask. A limit that resets further off than this (the hourly one) fails instead.
 */
const MAX_RATE_LIMIT_WAIT_MS = 65_000;
const MAX_RATE_LIMIT_WAITS = 5;

const REPO_FIELDS = `
  databaseId id nameWithOwner description stargazerCount isArchived
  primaryLanguage { name }
  repositoryTopics(first: 20) { nodes { topic { name } } }
  pkg: object(expression: "HEAD:package.json") { ... on Blob { text } }
  pyproject: object(expression: "HEAD:pyproject.toml") { ... on Blob { text } }
  requirements: object(expression: "HEAD:requirements.txt") { ... on Blob { text } }
  gomod: object(expression: "HEAD:go.mod") { ... on Blob { text } }
  cargo: object(expression: "HEAD:Cargo.toml") { ... on Blob { text } }
`;

interface Blob {
  text: string | null;
}

interface RepoNode {
  databaseId: number;
  id: string;
  nameWithOwner: string;
  description: string | null;
  stargazerCount: number;
  isArchived: boolean;
  primaryLanguage: { name: string } | null;
  repositoryTopics: { nodes: { topic: { name: string } }[] };
  pkg: Blob | null;
  pyproject: Blob | null;
  requirements: Blob | null;
  gomod: Blob | null;
  cargo: Blob | null;
}

interface GraphQLResponse<T> {
  data?: T | null;
  errors?: { message: string; type?: string }[];
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export class GitHubClient {
  constructor(
    private readonly token: string,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly sleep: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
    private readonly now: () => number = Date.now,
  ) {}

  /** Look up repos by owner/name. Keys of the result are lowercased owner/name; value null = not found. */
  async reposByName(
    names: readonly string[],
  ): Promise<Map<string, Repository | null>> {
    const unique = [...new Set(names.map((n) => n.toLowerCase()))];
    const out = new Map<string, Repository | null>();
    for (let i = 0; i < unique.length; i += NAME_BATCH) {
      const batch = unique.slice(i, i + NAME_BATCH);
      const aliases = batch
        .map((name, j) => {
          const [owner, repo] = name.split('/');
          return `r${j}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(repo)}) { ${REPO_FIELDS} }`;
        })
        .join('\n');
      const data = await this.graphql<Record<string, RepoNode | null>>(
        `query { ${aliases} }`,
      );
      batch.forEach((name, j) => {
        const node = data[`r${j}`];
        out.set(name, node ? toRepository(node) : null);
      });
    }
    return out;
  }

  /** Refresh repos by GraphQL node id (saved and skipped repos, R3). Missing ids = unavailable. */
  async reposByNodeIds(
    ids: readonly string[],
  ): Promise<Map<string, Repository | null>> {
    const out = new Map<string, Repository | null>();
    for (let i = 0; i < ids.length; i += NODE_BATCH) {
      const batch = ids.slice(i, i + NODE_BATCH);
      const data = await this.graphql<{ nodes: (RepoNode | null)[] }>(
        `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Repository { ${REPO_FIELDS} } } }`,
        { ids: batch },
      );
      batch.forEach((id, j) => {
        const node = data.nodes[j];
        out.set(id, node?.databaseId ? toRepository(node) : null);
      });
    }
    return out;
  }

  /** REST follows renames with a redirect; returns the current owner/name or null. */
  async currentName(nameWithOwner: string): Promise<string | null> {
    const res = await this.rest(`/repos/${nameWithOwner}`);
    if (res.status === 404) return null;
    await assertOk(res, `GET /repos/${nameWithOwner}`);
    const body = (await res.json()) as { full_name?: string };
    return body.full_name ?? null;
  }

  async readme(nameWithOwner: string): Promise<string | null> {
    const res = await this.rest(
      `/repos/${nameWithOwner}/readme`,
      'application/vnd.github.raw+json',
    );
    if (res.status === 404) return null;
    await assertOk(res, `GET readme ${nameWithOwner}`);
    return res.text();
  }

  /** Search API; returns owner/name of matching repos in order. */
  async searchRepos(query: string, perPage: number): Promise<string[]> {
    const params = new URLSearchParams({
      q: query,
      sort: 'stars',
      order: 'desc',
      per_page: String(perPage),
    });
    const res = await this.rest(`/search/repositories?${params.toString()}`);
    await assertOk(res, `search ${query}`);
    const body = (await res.json()) as { items?: { full_name: string }[] };
    return (body.items ?? []).map((item) => item.full_name);
  }

  /** Topic names matching a search term, most relevant first. */
  async searchTopics(term: string, perPage: number): Promise<string[]> {
    const params = new URLSearchParams({ q: term, per_page: String(perPage) });
    const res = await this.rest(`/search/topics?${params.toString()}`);
    await assertOk(res, `topic search ${term}`);
    const body = (await res.json()) as { items?: { name: string }[] };
    return (body.items ?? []).map((item) => item.name);
  }

  private async graphql<T>(
    query: string,
    variables?: Record<string, unknown>,
  ): Promise<T> {
    const res = await this.send(`${API}/graphql`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ query, variables }),
    });
    await assertOk(res, 'GraphQL');
    const body = (await res.json()) as GraphQLResponse<T>;
    // Partial errors (e.g. NOT_FOUND for one alias) are expected; only fail when there is no data at all.
    if (!body.data)
      throw new Error(
        `GraphQL: ${body.errors?.map((e) => e.message).join('; ') ?? 'no data'}`,
      );
    return body.data;
  }

  /** Every request is a read (GraphQL queries too), so a retry can't apply anything twice. */
  private async send(url: string, init: RequestInit): Promise<Response> {
    let retries = 0;
    let rateLimitWaits = 0;
    for (;;) {
      const delay = RETRY_DELAYS_MS[retries];
      let res: Response;
      try {
        res = await this.fetchImpl(url, init);
      } catch (error) {
        if (delay === undefined) throw error; // the connection keeps dropping
        retries++;
        await this.sleep(delay);
        continue;
      }
      if (TRANSIENT_STATUS.has(res.status) && delay !== undefined) {
        retries++;
        await res.body?.cancel();
        await this.sleep(delay);
        continue;
      }
      const wait = rateLimitWait(res, this.now());
      if (
        wait !== null &&
        wait <= MAX_RATE_LIMIT_WAIT_MS &&
        rateLimitWaits < MAX_RATE_LIMIT_WAITS
      ) {
        rateLimitWaits++;
        await res.body?.cancel();
        await this.sleep(wait);
        continue;
      }
      return res;
    }
  }

  private rest(
    path: string,
    accept = 'application/vnd.github+json',
  ): Promise<Response> {
    return this.send(`${API}${path}`, {
      headers: {
        authorization: `Bearer ${this.token}`,
        accept,
        'x-github-api-version': '2022-11-28',
      },
    });
  }
}

/** How long GitHub asks us to wait before trying again, or null when the response isn't a rate limit. */
function rateLimitWait(res: Response, nowMs: number): number | null {
  if (res.status !== 403 && res.status !== 429) return null;
  const retryAfter = res.headers.get('retry-after');
  if (retryAfter !== null) return Number(retryAfter) * 1000;
  const reset = res.headers.get('x-ratelimit-reset');
  if (res.headers.get('x-ratelimit-remaining') === '0' && reset !== null)
    return Math.max(0, Number(reset) * 1000 - nowMs) + 1000; // a second's margin for clock skew
  return null;
}

async function assertOk(res: Response, what: string): Promise<void> {
  if (res.ok) return;
  const detail = await res.text().catch(() => '');
  throw new Error(`${what} failed: HTTP ${res.status} ${detail.slice(0, 200)}`);
}

function toRepository(node: RepoNode): Repository {
  const deps = new Set<string>([
    ...(node.pkg?.text ? packageJsonDeps(node.pkg.text) : []),
    ...(node.pyproject?.text ? pyprojectDeps(node.pyproject.text) : []),
    ...(node.requirements?.text
      ? requirementsDeps(node.requirements.text)
      : []),
    ...(node.gomod?.text ? goModDeps(node.gomod.text) : []),
    ...(node.cargo?.text ? cargoDeps(node.cargo.text) : []),
  ]);
  return {
    id: node.databaseId,
    nodeId: node.id,
    nameWithOwner: node.nameWithOwner,
    description: node.description,
    primaryLanguage: node.primaryLanguage?.name ?? null,
    topics: node.repositoryTopics.nodes.map((n) => n.topic.name),
    dependencies: [...deps].sort(),
    isArchived: node.isArchived,
    stars: node.stargazerCount,
  };
}
