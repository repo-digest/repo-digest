import { expect, test, type Page } from '@playwright/test';

const LESSONS = 'assessments/lessons.json';
const OUTCOMES = 'state/lessons.json';

const source = (runId: string, repo: string, evidence: string) => ({
  runId,
  repo,
  commit: `c${runId}`,
  evidence,
  detail: `docs/${runId}.md:12`,
});
const lesson = (
  n: number,
  text: string,
  ...sources: ReturnType<typeof source>[]
) => ({ id: `L${n}`, text, use: `Use ${n}`, effort: 'low', sources });

const four = {
  version: 1,
  nextId: 5,
  lessons: [
    lesson(1, 'Keep the error text', source('1', 'acme/rocket', 'claimed')),
    lesson(
      2,
      'Judge a tool by its total cost, and not by the number that its own page puts first',
      source('1', 'acme/rocket', 'observed'),
      source('2', 'acme/drill', 'measured'),
    ),
    lesson(3, 'Pin every version', source('2', 'acme/drill', 'observed')),
    lesson(4, 'Name a stop condition', source('2', 'acme/drill', 'claimed')),
  ],
};

/** An app that is set up, with these files in the data repo. A commit changes the files it serves. */
async function open(page: Page, files: Record<string, object>) {
  const repo = new Map(
    Object.entries(files).map(([path, value]) => [path, JSON.stringify(value)]),
  );
  await page.clock.install();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const json = (body: unknown) => route.fulfill({ json: body });
    if (path === '/search/topics')
      return json({ items: [{ name: 'react', short_description: null }] });
    const file = path.match(/\/contents\/(.+)$/)?.[1];
    if (file !== undefined) {
      const text = repo.get(file);
      return text === undefined
        ? route.fulfill({ status: 404, body: '' })
        : route.fulfill({ body: text });
    }
    if (path.endsWith('/git/trees')) {
      const { tree } = req.postDataJSON() as {
        tree: { path: string; content: string }[];
      };
      for (const f of tree) repo.set(f.path, f.content);
      return json({ sha: 'tree' });
    }
    if (path.includes('/git/ref/heads/'))
      return json({ object: { sha: 'head' } });
    if (path.includes('/git/commits/')) return json({ tree: { sha: 'tree' } });
    if (path.endsWith('/git/commits')) return json({ sha: 'new' });
    if (path.includes('/actions/')) return json({ total_count: 0 });
    return json({});
  });
  await page.goto('/#/setup');
  await page.getByLabel('Token').fill('test-token');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('combobox', { name: 'Search topics' }).fill('rea');
  await page.clock.runFor(1000);
  await page.getByRole('option', { name: /react/ }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('link', { name: 'Lessons' }).click();
  return repo;
}

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });
const texts = (page: Page) => page.locator('.lesson-text');
const outcomes = (repo: Map<string, string>) =>
  (
    JSON.parse(repo.get(OUTCOMES) ?? '{"outcomes":{}}') as {
      outcomes: Record<string, { value: unknown }>;
    }
  ).outcomes;
const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);

test('verify lessons: copy a prompt, paste the results, keep them (FR-021l-n)', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const repo = await open(page, { [LESSONS]: four });
  // The strongest evidence first, then the newest.
  await expect(texts(page)).toHaveText([
    /^Judge a tool/,
    'Pin every version',
    'Name a stop condition',
    'Keep the error text',
  ]);
  await button(page, 'Select the top 3').click();
  await expect(page.locator('.pick-count')).toHaveText('3 picked');
  await page.getByRole('checkbox', { name: 'Select L4' }).uncheck();
  await page.screenshot({ path: 'test-results/lessons-picked.png' });
  await noOverflow(page);
  await button(page, 'Copy prompt').click();
  await expect(page.locator('.saved-notice')).toContainText(
    'Copied a prompt for 2 lessons.',
  );
  await expect(page.locator('.pick-bar')).toHaveCount(0);
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  expect(prompt).toContain('### L2: Judge a tool by its total cost');
  expect(prompt).toContain('https://github.com/acme/drill/tree/c2 (measured)');
  expect(prompt).toContain('### L3: Pin every version');
  expect(prompt).not.toContain('### L4');

  await button(page, 'Paste results').click();
  const sheet = page.getByRole('dialog', { name: 'Paste results' });
  await sheet.getByRole('textbox').fill('Nothing useful');
  await expect(sheet).toContainText('No results table found.');
  await sheet
    .getByRole('textbox')
    .fill(
      '| lesson | result | reason |\n| --- | --- | --- |\n| L2 | Proven | Cost fell 12% |\n| L3 | Already do this | package.json |\n| L9 | Proven | Not here |',
    );
  await expect(sheet).toContainText('Not in your lessons: L9');
  await page.screenshot({ path: 'test-results/lessons-paste.png' });
  await noOverflow(page);
  await button(page, 'Apply 2 results').click();
  await expect(page.locator('.saved-notice')).toHaveText('Applied 2 results.');
  await expect(texts(page)).toHaveText([
    'Name a stop condition',
    'Keep the error text',
    /^Judge a tool/,
    'Pin every version',
  ]);
  await page.clock.runFor(6000);
  await expect
    .poll(() => outcomes(repo))
    .toMatchObject({
      L2: { value: { result: 'proven', reason: 'Cost fell 12%' } },
      L3: { value: { result: 'already', reason: 'package.json' } },
    });
  // The app never writes the file that the workflow owns.
  expect(repo.get(LESSONS)).toBe(JSON.stringify(four));

  await page.getByRole('button', { name: /^Proven 1$/ }).click();
  await expect(texts(page)).toHaveText([/^Judge a tool/]);
  await page.reload();
  await expect(texts(page)).toHaveText([/^Judge a tool/]);
});

test('an opened lesson shows its sources, and its result can be set by hand', async ({
  page,
}) => {
  const repo = await open(page, { [LESSONS]: four });
  await page.getByRole('button', { name: /Judge a tool/ }).click();
  const sources = page.getByRole('list', { name: 'Sources of L2' });
  await expect(sources.getByRole('listitem')).toHaveCount(2);
  await expect(
    page.getByRole('link', { name: 'Code of acme/drill that was read' }),
  ).toHaveAttribute('href', 'https://github.com/acme/drill/tree/c2');
  await expect(
    page.getByRole('link', { name: 'Assessment of acme/drill' }),
  ).toHaveAttribute('href', /\/assessments\/2\.md#acmedrill$/);
  const result = page.getByRole('combobox', { name: 'Result of L2' });
  await result.selectOption('Rejected');
  await expect(page.locator('.seal.rejected')).toBeVisible();
  await page.screenshot({ path: 'test-results/lessons-open.png' });
  await noOverflow(page);
  await result.selectOption('Not verified');
  await expect(page.locator('.seal')).toHaveCount(0);
  await page.clock.runFor(6000);
  await expect.poll(() => outcomes(repo)['L2']?.value).toBeNull();
});

test('search and filter narrow the list, and picks outlive them', async ({
  page,
}) => {
  await open(page, { [LESSONS]: four });
  await page.getByRole('checkbox', { name: 'Select L3' }).check();
  await page
    .getByRole('searchbox', { name: 'Search lessons' })
    .fill('ROCKET error');
  await expect(texts(page)).toHaveText(['Keep the error text']);
  await expect(page.locator('.pick-count')).toHaveText('1 picked 1 not shown');
  await page.getByRole('button', { name: /^Rejected 0$/ }).click();
  await expect(
    page.getByText('No lesson matches "ROCKET error" in Rejected.'),
  ).toBeVisible();
});

test('without lessons, the screen says where they come from', async ({
  page,
}) => {
  await open(page, {});
  await expect(page.getByText('No lessons yet.')).toBeVisible();
  await expect(button(page, 'Paste results')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/lessons-empty.png' });
});

test('the four tabs fit a narrow phone', async ({ page }) => {
  await open(page, { [LESSONS]: four });
  await page.setViewportSize({ width: 320, height: 640 });
  await noOverflow(page);
  const tabs = page.locator('.tabs a');
  await expect(tabs).toHaveCount(4);
  for (const tab of await tabs.all()) {
    const { left, right, overflow } = await tab.evaluate((el) => {
      const { left, right } = el.getBoundingClientRect();
      return { left, right, overflow: el.scrollWidth - el.clientWidth };
    });
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(320);
    expect(overflow).toBeLessThanOrEqual(0);
  }
  await page.screenshot({ path: 'test-results/lessons-narrow.png' });
});
