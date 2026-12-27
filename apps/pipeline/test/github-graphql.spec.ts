import { describe, expect, it } from 'vitest';
import { GitHubClient } from '../src/github.js';

const node = (id: number) => ({
  databaseId: id,
  id: `n${id}`,
  nameWithOwner: `acme/r${id}`,
  description: null,
  stargazerCount: 1,
  isArchived: false,
  primaryLanguage: null,
  repositoryTopics: { nodes: [] },
});

/** A client whose every GraphQL query gets this answer. */
function answering(answer: () => Response) {
  const warnings: string[] = [];
  const client = new GitHubClient(
    't',
    async () => answer(),
    async () => undefined,
    Date.now,
    (m) => warnings.push(m),
  );
  return { client, warnings };
}
const json = (body: unknown, status = 200) =>
  answering(() => new Response(JSON.stringify(body), { status }));

describe('GraphQL answers', () => {
  it('a null with NOT_FOUND is a repo that is gone', async () => {
    const { client } = json({
      data: { nodes: [node(1), null] },
      errors: [{ type: 'NOT_FOUND', path: ['nodes', 1], message: 'gone' }],
    });
    const found = await client.reposByNodeIds(['n1', 'n2']);
    expect(found.get('n2')).toBeNull();
  });

  it("a null that GitHub's own failure left is no answer, not a repo that is gone", async () => {
    const error = {
      message: 'Something went wrong while executing your query',
    };
    const nodes = json({
      data: { nodes: [node(1), null] },
      errors: [{ ...error, path: ['nodes', 1] }],
    });
    const byId = await nodes.client.reposByNodeIds(['n1', 'n2']);
    expect([...byId.keys()]).toEqual(['n1']);
    expect(nodes.warnings.join()).toMatch(/1 of 2/);

    const names = json({
      data: { r0: node(1), r1: null },
      errors: [{ ...error, path: ['r1'] }],
    });
    const byName = await names.client.reposByName(['acme/r1', 'acme/r2']);
    expect([...byName.keys()]).toEqual(['acme/r1']);
  });

  it('fails when its own failures left every repo null', async () => {
    const { client } = json({
      data: { r0: null },
      errors: [{ message: 'Something went wrong', path: ['r0'] }],
    });
    await expect(client.reposByName(['acme/r1'])).rejects.toThrow(
      /Something went wrong/,
    );
  });

  it.each([
    ['a spent rate limit', { type: 'RATE_LIMITED', message: 'limit exceeded' }],
    ['a broken query', { message: "Field 'x' doesn't exist on type 'Y'" }],
  ])('%s stays fatal, also in the refresh', async (_name, error) => {
    const { client } = json({ errors: [error] });
    await expect(client.reposByNodeIds(['n1'])).rejects.toThrow(error.message);
    await expect(client.reposByName(['acme/r1'])).rejects.toThrow(
      error.message,
    );
  });

  it('a refused token stays fatal, also in the refresh', async () => {
    const { client } = json({ message: 'Bad credentials' }, 401);
    await expect(client.reposByNodeIds(['n1'])).rejects.toThrow(/HTTP 401/);
  });

  it('a body cut off halfway is no answer: the refresh goes on without it', async () => {
    const { client, warnings } = answering(() => new Response('{"data": {'));
    expect((await client.reposByNodeIds(['n1'])).size).toBe(0);
    expect(warnings.join()).toMatch(/1 of 1/);
  });
});
