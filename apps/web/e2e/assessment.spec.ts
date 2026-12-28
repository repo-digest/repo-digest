import { expect, test, type Page } from '@playwright/test';

const t0 = '2026-12-01T00:00:00.000Z';
const RUNS = 'assessments/runs.json';

const savedEntry = (id: number, name: string) => ({
  repo: {
    id,
    nodeId: `n${id}`,
    nameWithOwner: name,
    description: `About ${name}`,
    primaryLanguage: 'TypeScript',
    topics: ['react'],
    dependencies: [],
    isArchived: false,
    stars: 1000 - id,
  },
  savedAt: t0,
  origin: 'digest',
  note: { value: '', updatedAt: t0 },
  status: { value: 'to-try', updatedAt: t0 },
  removed: { value: false, updatedAt: t0 },
});

type Verdicts = [name: string, verdict: string, reason: string][];
const run = (
  id: string,
  verdicts: Verdicts,
  finishedAt = '2026-12-15T00:00:00.000Z',
) => ({
  id,
  finishedAt,
  rules: 'personal',
  handoff: 'Verify these repos',
  verdicts: verdicts.map(([name, verdict, reason]) => ({
    name,
    commit: 'c1',
    verdict,
    reason,
  })),
});

class FakeGitHub {
  files = new Map<string, string>();
  /** Inputs of each started assessment. Its run id is 7000 plus its place, from 1. */
  started: { repos: string; rules: string }[] = [];
  conclusions = new Map<number, string>();
  hasWorkflow = true;
  /** Runs before a commit is answered, to act while a sync is under way. */
  duringCommit: (() => Promise<void>) | null = null;
  repos = new Map<string, object>();

  write(path: string, value: object) {
    this.files.set(path, JSON.stringify(value));
  }
  saved(id: number) {
    const file = JSON.parse(this.files.get('state/saved.json') ?? '{}') as {
      saved: Record<string, ReturnType<typeof savedEntry>>;
    };
    return file.saved[String(id)];
  }
}

async function open(page: Page, saved: Record<string, object>) {
  const gh = new FakeGitHub();
  gh.write('state/saved.json', { version: 1, saved });
  await page.clock.install();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, json: body });
    if (path === '/search/topics')
      return json({ items: [{ name: 'react', short_description: null }] });
    const file = path.match(/\/contents\/(.+)$/)?.[1];
    if (file !== undefined) {
      const text = gh.files.get(file);
      return text === undefined
        ? route.fulfill({ status: 404, body: '' })
        : route.fulfill({ body: text });
    }
    if (path.endsWith('/git/trees')) {
      const { tree } = req.postDataJSON() as {
        tree: { path: string; content: string }[];
      };
      for (const f of tree) gh.files.set(f.path, f.content);
      const act = gh.duringCommit;
      gh.duringCommit = null;
      await act?.();
      return json({ sha: 'tree' });
    }
    if (path.includes('/git/ref/heads/'))
      return json({ object: { sha: 'head' } });
    if (path.includes('/git/commits/')) return json({ tree: { sha: 'tree' } });
    if (path.endsWith('/git/commits')) return json({ sha: 'new' });
    if (path.includes('/git/refs/heads/')) return json({});
    if (path.endsWith('/workflows/assess.yml/dispatches')) {
      if (!gh.hasWorkflow) return json({}, 404);
      const body = req.postDataJSON() as { inputs: (typeof gh.started)[0] };
      gh.started.push(body.inputs);
      return json({ workflow_run_id: 7000 + gh.started.length });
    }
    const runId = path.match(/\/actions\/runs\/(\d+)$/)?.[1];
    if (runId) {
      const conclusion = gh.conclusions.get(Number(runId)) ?? null;
      return conclusion === 'deleted' ? json({}, 404) : json({ conclusion });
    }
    if (path.includes('/actions/')) return json({ total_count: 0 });
    const repo = gh.repos.get(path.replace('/repos/', '').toLowerCase());
    if (repo) return json(repo);
    if (path.startsWith('/repos/nobody/')) return json({}, 404);
    if (path.startsWith('/repos/')) return json({}); // token check
    return route.abort();
  });
  await page.goto('/#/setup');
  await page.getByLabel('Token').fill('test-token');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('combobox', { name: 'Search topics' }).fill('rea');
  await page.clock.runFor(1000);
  await page.getByRole('option', { name: /react/ }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('link', { name: 'Saved' }).click();
  return gh;
}

const two = {
  '1': savedEntry(1, 'acme/rocket'),
  '2': savedEntry(2, 'acme/drill'),
};
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });

async function start(page: Page) {
  await button(page, 'Select unreviewed').click();
  await button(page, 'Assess').click();
  await page.getByRole('radio', { name: 'Personal rules' }).check();
  await button(page, 'Assess 2 repos').click();
  await expect(page.getByText('Assessing 2 repos.')).toBeVisible();
}

const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);

test('assess picked repos, then apply the verdicts (FR-021f)', async ({
  page,
}) => {
  const gh = await open(page, two);
  // An edit that has not synced yet must reach the data repo before the workflow reads it.
  await button(page, 'Add note on acme/rocket').click();
  await page
    .getByRole('textbox', { name: 'Note for acme/rocket' })
    .fill('mine');
  await button(page, 'Save note').click();
  await button(page, 'Select unreviewed').click();
  await button(page, 'Assess').click();
  await page.getByRole('radio', { name: 'Personal rules' }).check();
  await page.screenshot({ path: 'test-results/assess-start.png' });
  await button(page, 'Assess 2 repos').click();
  await expect(page.getByText('Assessing 2 repos.')).toBeVisible();
  expect(gh.started).toEqual([
    { repos: 'acme/rocket acme/drill', rules: 'personal' },
  ]);
  expect(gh.saved(1)?.note.value).toBe('mine');
  await button(page, 'Select unreviewed').click();
  await expect(button(page, 'Assess')).toBeDisabled();

  gh.write(RUNS, {
    version: 1,
    runs: [
      run('7001', [
        ['acme/rocket', 'Trial', 'Solid'],
        ['acme/drill', 'Skip', 'Stale'],
      ]),
    ],
  });
  gh.conclusions.set(7001, 'success');
  await page.clock.runFor(21_000); // the app's own check finds it
  await button(page, '2 verdicts ready').click();
  const panel = page.getByRole('region', { name: 'Assessment verdicts' });
  await expect(panel).toContainText('Judged by personal rules.');
  await expect(
    panel.getByRole('link', { name: 'Full report' }),
  ).toHaveAttribute('href', /\/blob\/main\/assessments\/7001\.md$/);
  await page.screenshot({ path: 'test-results/assess-verdicts.png' });
  await noOverflow(page);
  await button(page, 'Later').click();
  await button(page, '2 verdicts ready').click();
  await button(page, 'Apply 2 verdicts').click();
  await expect(page.locator('.saved-notice')).toHaveText('Applied 2 verdicts.');
  await expect(button(page, 'Last assessment')).toBeVisible();
  await page.clock.runFor(6000);
  await expect
    .poll(() => gh.saved(1)?.note.value)
    .toBe('Verdict: Trial - Solid\nmine');
  expect(gh.saved(2)?.status.value).toBe('dropped');

  // Kept over a reload: the run is handled, and the rules are remembered.
  await page.reload();
  await button(page, 'Last assessment').click();
  await expect(button(page, 'Discard')).toHaveCount(0);
  await button(page, 'Close').click();
  await page.getByRole('checkbox', { name: 'Select acme/rocket' }).check();
  await button(page, 'Assess').click();
  await expect(
    page.getByRole('radio', { name: 'Personal rules' }),
  ).toBeChecked();
});

test('a failed or refused assessment says so and changes nothing', async ({
  page,
}) => {
  const gh = await open(page, two);
  await start(page);
  gh.conclusions.set(7001, 'failure');
  await page.clock.runFor(21_000);
  await expect(page.getByText('The assessment failed.')).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Open the run' }),
  ).toHaveAttribute('href', /\/actions\/runs\/7001$/);
  await page.screenshot({ path: 'test-results/assess-failed.png' });
  await button(page, 'Dismiss').click();
  await expect(page.getByText('The assessment failed.')).toHaveCount(0);

  // Deleted on GitHub before the app saw its end: the app does not wait forever.
  await start(page);
  gh.conclusions.set(7002, 'deleted');
  await page.clock.runFor(21_000);
  await expect(page.getByText('The assessment failed.')).toBeVisible();
  await button(page, 'Dismiss').click();

  gh.hasWorkflow = false;
  await button(page, 'Select unreviewed').click();
  await button(page, 'Assess').click();
  await button(page, 'Assess 2 repos').click();
  await expect(
    page.getByText('The data repo has no assess.yml workflow yet.'),
  ).toBeVisible();
  await expect(page.getByText('Assessing')).toHaveCount(0);
  expect(gh.saved(1)?.note.value).toBe('');
});

test('an edit just before Assess does not look like a failed sync', async ({
  page,
}) => {
  const gh = await open(page, two);
  await button(page, 'Add note on acme/rocket').click();
  await page
    .getByRole('textbox', { name: 'Note for acme/rocket' })
    .fill('mine');
  await button(page, 'Save note').click();
  // The edit's own delayed sync comes due while the one that Assess waits for is still running.
  gh.duringCommit = () => page.clock.runFor(6000);
  await start(page);
  expect(gh.started).toHaveLength(1);
});

test('at most 10 repos can be assessed at once', async ({ page }) => {
  await open(
    page,
    Object.fromEntries(
      Array.from({ length: 11 }, (_, i) => [
        String(i + 1),
        savedEntry(i + 1, `acme/repo-${i + 1}`),
      ]),
    ),
  );
  await button(page, 'Select unreviewed').click();
  await button(page, 'Assess').click();
  await expect(
    page.getByText('Select 10 repos at most. You have 11.'),
  ).toBeVisible();
  await expect(button(page, 'Assess 11 repos')).toBeDisabled();
  await page
    .getByRole('checkbox', { name: 'Select acme/repo-1', exact: true })
    .uncheck();
  await expect(button(page, 'Assess 10 repos')).toBeEnabled();
});

test('add a repo by its URL, also to an empty list (FR-021e)', async ({
  page,
}) => {
  const gh = await open(page, {});
  const details = {
    id: 42,
    node_id: 'n42',
    full_name: 'acme/Anvil',
    description: 'Drops well',
    language: 'Rust',
    topics: ['tools'],
    archived: false,
    private: false,
    stargazers_count: 77,
  };
  gh.repos.set('acme/anvil', details);
  gh.repos.set('acme/secret', { ...details, id: 43, private: true });
  await button(page, 'Add repo').click();
  const input = page.getByRole('textbox', { name: /GitHub repo/ });
  await expect(input).toBeFocused();
  await input.fill('https://example.com/acme/anvil');
  await expect(
    page.getByText("That isn't a link to a GitHub repo."),
  ).toBeVisible();
  await expect(button(page, 'Add to saved')).toBeDisabled();
  for (const name of ['nobody/nothing', 'acme/secret']) {
    await input.fill(name);
    await input.press('Enter');
    await expect(page.getByText(`No public repo at ${name}.`)).toBeVisible();
  }
  await page.screenshot({ path: 'test-results/add-repo.png' });
  await noOverflow(page);
  await input.fill('https://github.com/acme/anvil/issues/3');
  await button(page, 'Add to saved').click();
  await expect(page.locator('.saved-notice')).toHaveText('Added acme/Anvil.');
  await expect(page.locator('.saved-item .saved-head a')).toHaveText([
    'acme/Anvil',
  ]);
  await page.clock.runFor(6000);
  await expect.poll(() => gh.saved(42)?.origin).toBe('manual');

  await button(page, 'Add repo').click();
  await input.fill('acme/anvil');
  await input.press('Enter');
  await expect(page.getByText('acme/Anvil is already saved.')).toBeVisible();
});
