import { expect, test, type Page } from '@playwright/test';

// The full browser: Playwright's lighter headless one refuses every notification.
test.use({ channel: 'chromium' });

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
  /** The jobs of each run, as GitHub lists them. */
  jobs = new Map<number, object[]>();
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
    const jobsOf = path.match(/\/actions\/runs\/(\d+)\/jobs$/)?.[1];
    if (jobsOf) return json({ jobs: gh.jobs.get(Number(jobsOf)) ?? [] });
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

const openCard = (page: Page, name: string) =>
  page
    .locator('.saved-item')
    .filter({ hasText: name })
    .locator('.saved-summary')
    .click();
const ready = (page: Page, text: string) =>
  expect(page.locator('.assessment-line')).toContainText(text);
const look = (page: Page) => button(page, 'Look at them').click();
const verdicts = (page: Page, title = /verdicts? ready/) =>
  page.getByRole('dialog', { name: title });
async function lastAssessment(page: Page) {
  await button(page, 'More actions').click();
  await button(page, 'Last assessment').click();
}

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
  await openCard(page, 'acme/rocket');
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
  await page.getByRole('checkbox', { name: 'Select acme/rocket' }).check();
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
  await ready(page, '2 verdicts ready');
  await look(page);
  const panel = verdicts(page);
  await expect(panel).toContainText(
    'Assessed 15 Dec 2026 by your personal rules.',
  );
  await expect(panel).toContainText('Solid');
  await expect(
    panel.getByRole('link', { name: 'Full assessment of acme/drill' }),
  ).toHaveAttribute('href', /\/blob\/main\/assessments\/7001\.md#acmedrill$/);
  await expect(
    panel.getByRole('link', { name: 'Whole report' }),
  ).toHaveAttribute('href', /\/blob\/main\/assessments\/7001\.md$/);
  await page.screenshot({ path: 'test-results/assess-verdicts.png' });
  await noOverflow(page);
  await button(page, 'Later').click();
  await look(page);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await look(page);
  await button(page, 'Apply 2 verdicts').click();
  await expect(page.locator('.saved-notice')).toHaveText('Applied 2 verdicts.');
  await page.clock.runFor(6000);
  await expect
    .poll(() => gh.saved(1)?.note.value)
    .toBe('Verdict: Trial - Solid\nmine');
  expect(gh.saved(2)?.status.value).toBe('dropped');

  // Kept over a reload: the run is handled, and the rules are remembered.
  await page.reload();
  await openCard(page, 'acme/rocket');
  await expect(
    page.getByRole('link', { name: 'Full assessment of acme/rocket' }),
  ).toHaveAttribute('href', /7001\.md#acmerocket$/);
  await lastAssessment(page);
  await expect(verdicts(page, /Last assessment/)).toBeVisible();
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

test('a running assessment shows how far it is (FR-021i)', async ({ page }) => {
  const gh = await open(page, two);
  await start(page);
  const bar = page.getByRole('progressbar', { name: 'Assessment progress' });
  const percent = async () => Number(await bar.getAttribute('value'));
  await expect(page.getByText('Waiting for GitHub to start.')).toBeVisible();
  const since = await page.evaluate(() => new Date().toISOString());
  gh.jobs.set(7001, [
    {
      name: 'assess',
      status: 'in_progress',
      conclusion: null,
      started_at: since,
      steps: [{ name: 'Assess', status: 'in_progress', started_at: since }],
    },
  ]);
  await page.clock.runFor(11_000);
  await expect(page.getByText('Claude is reading the code.')).toBeVisible();
  const before = await percent();
  expect(before).toBeGreaterThanOrEqual(14);
  await page.screenshot({ path: 'test-results/assess-progress.png' });
  await noOverflow(page);
  await page.clock.fastForward(60_000);
  await expect.poll(percent).toBeGreaterThan(before + 15);
  expect(await percent()).toBeLessThan(80);
});

test('an assessment that ends in the background notifies (FR-021i)', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['notifications']);
  const gh = await open(page, two);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await start(page);
  const shown = () =>
    page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      const all = (await registration?.getNotifications()) ?? [];
      return all.map((n) => `${n.title} | ${n.body}`);
    });
  await page.evaluate(() =>
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' }),
  );
  await page.clock.runFor(11_000);
  expect(await shown()).toEqual([]);
  gh.write(RUNS, {
    version: 1,
    runs: [run('7001', [['acme/rocket', 'Trial', 'Solid']])],
  });
  gh.conclusions.set(7001, 'success');
  await page.clock.runFor(11_000);
  await expect.poll(shown).toEqual(['1 verdict ready | acme/rocket: Trial']);

  // A tap brings the user to the verdicts, wherever the app was.
  await page.getByRole('link', { name: 'Tags' }).click();
  await expect(page).toHaveURL(/#\/tags$/);
  await context.serviceWorkers()[0]?.evaluate(async () => {
    const sw = globalThis as unknown as {
      registration: ServiceWorkerRegistration;
    };
    const [notification] = await sw.registration.getNotifications();
    const Tap = Reflect.get(globalThis, 'NotificationEvent') as new (
      type: string,
      init: object,
    ) => Event;
    dispatchEvent(new Tap('notificationclick', { notification }));
  });
  await expect(page).toHaveURL(/#\/saved$/);
  await expect.poll(shown).toEqual([]);
});

test('a new assessment is offered before older ones that still wait', async ({
  page,
}) => {
  const gh = await open(page, two);
  const older = run(
    '1',
    [['acme/drill', 'Trial', 'Old request']],
    '2026-12-14T00:00:00.000Z',
  );
  gh.write(RUNS, { version: 1, runs: [older] });
  await page.reload();
  await ready(page, '1 verdict ready');

  await page.getByRole('checkbox', { name: 'Select acme/rocket' }).check();
  await button(page, 'Assess').click();
  await button(page, 'Assess 1 repo').click();
  await expect(page.getByText('Assessing 1 repo.')).toBeVisible();
  expect(gh.started[0]?.repos).toBe('acme/rocket');
  gh.write(RUNS, {
    version: 1,
    runs: [older, run('7001', [['acme/rocket', 'Adopt', 'New request']])],
  });
  gh.conclusions.set(7001, 'success');
  await page.clock.runFor(21_000);

  const panel = verdicts(page);
  await ready(page, '1 verdict ready');
  await look(page);
  await expect(panel).toContainText('New request');
  await expect(panel).not.toContainText('Old request');
  await button(page, 'Apply 1 verdict').click();

  // Handling the new run does not lose the older one, also not over a reload.
  await page.reload();
  await ready(page, '1 verdict ready');
  await look(page);
  await expect(panel).toContainText('Old request');
  await button(page, 'Discard').click();
  await expect(button(page, 'Look at them')).toHaveCount(0);
  await page.reload();
  await expect(button(page, 'Look at them')).toHaveCount(0);
});

test('a run that finishes meanwhile does not replace the open verdicts', async ({
  page,
}) => {
  const gh = await open(page, two);
  const older = run(
    '1',
    [['acme/drill', 'Trial', 'Being read']],
    '2026-12-14T00:00:00.000Z',
  );
  const newer = run('2', [['acme/rocket', 'Skip', 'Not seen yet']]);
  gh.write(RUNS, { version: 1, runs: [older] });
  await page.reload();
  const panel = verdicts(page);
  await ready(page, '1 verdict ready');
  await look(page);
  await expect(panel).toContainText('Being read');

  gh.write(RUNS, { version: 1, runs: [older, newer] });
  const read = page.waitForResponse((r) => r.url().includes(RUNS));
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await read;
  await page.clock.runFor(1000);
  await button(page, 'Apply 1 verdict').click();
  await page.clock.runFor(6000);
  await expect
    .poll(() => gh.saved(2)?.note.value)
    .toBe('Verdict: Trial - Being read');
  expect(gh.saved(1)?.status.value).toBe('to-try');
  await ready(page, '1 verdict ready');
  await look(page);
  await expect(panel).toContainText('Not seen yet');
});

test('an edit just before Assess does not look like a failed sync', async ({
  page,
}) => {
  const gh = await open(page, two);
  await openCard(page, 'acme/rocket');
  await button(page, 'Add note on acme/rocket').click();
  await page
    .getByRole('textbox', { name: 'Note for acme/rocket' })
    .fill('mine');
  await button(page, 'Save note').click();
  // The edit's own delayed sync comes due while the one that Assess waits for is still running.
  gh.duringCommit = () => page.clock.fastForward(6000); // runFor replays every frame, too slow here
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
  await button(page, 'Cancel').click();
  await page
    .getByRole('checkbox', { name: 'Select acme/repo-1', exact: true })
    .uncheck();
  await button(page, 'Assess').click();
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
  await expect(page.locator('.saved-item .saved-name')).toHaveText([
    'acme/Anvil',
  ]);
  await page.clock.runFor(6000);
  await expect.poll(() => gh.saved(42)?.origin).toBe('manual');

  await button(page, 'Add repo').click();
  await input.fill('acme/anvil');
  await input.press('Enter');
  await expect(page.getByText('acme/Anvil is already saved.')).toBeVisible();
});
