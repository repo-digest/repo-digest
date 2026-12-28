import { expect, test, type Locator, type Page } from '@playwright/test';

const t0 = '2026-12-01T00:00:00.000Z';

const savedEntry = (
  id: number,
  name: string,
  stars: number,
  reviewed?: boolean,
) => ({
  repo: {
    id,
    nodeId: `n${id}`,
    nameWithOwner: name,
    description: `About ${name}`,
    primaryLanguage: 'TypeScript',
    topics: ['react'],
    dependencies: [],
    isArchived: false,
    stars,
  },
  savedAt: t0,
  origin: 'digest',
  note: { value: '', updatedAt: t0 },
  status: { value: 'to-try', updatedAt: t0 },
  removed: { value: false, updatedAt: t0 },
  ...(reviewed === undefined
    ? {}
    : { reviewed: { value: reviewed, updatedAt: t0 } }),
});

const history = (...points: [string, number][]) =>
  points.map(([date, stars]) => ({ date, stars }));

/** A data repo holding saved repos and star snapshots. Commits update the files it serves. */
async function mockDataRepo(page: Page): Promise<Map<string, string>> {
  const files = new Map<string, string>([
    [
      'state/saved.json',
      JSON.stringify({
        version: 1,
        saved: {
          // Saved order is the opposite of star order, so sorting is visible.
          '1': savedEntry(1, 'acme/small', 50),
          '2': savedEntry(2, 'acme/falling', 900),
          '3': savedEntry(3, 'acme/rising', 300, true),
          '4': savedEntry(4, 'acme/no-snapshot', 400),
        },
      }),
    ],
    [
      'snapshots/stars.json',
      JSON.stringify({
        version: 1,
        repos: {
          '1': { nodeId: 'n1', history: history(['2026-12-12', 60]) },
          '2': {
            nodeId: 'n2',
            history: history(['2026-12-11', 1000], ['2026-12-12', 990]),
          },
          '3': {
            nodeId: 'n3',
            history: history(['2026-12-11', 2000], ['2026-12-12', 2120]),
          },
        },
      }),
    ],
  ]);
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path === '/search/topics')
      return route.fulfill({
        json: { items: [{ name: 'react', short_description: null }] },
      });
    const file = path.match(/\/contents\/(.+)$/)?.[1];
    if (file !== undefined) {
      const text = files.get(file);
      return text === undefined
        ? route.fulfill({ status: 404, body: '' })
        : route.fulfill({ body: text });
    }
    if (path.endsWith('/git/trees')) {
      const body = req.postDataJSON() as {
        tree: { path: string; content: string }[];
      };
      for (const f of body.tree) files.set(f.path, f.content);
      return route.fulfill({ json: { sha: 'tree' } });
    }
    if (path.includes('/git/ref/heads/'))
      return route.fulfill({ json: { object: { sha: 'head' } } });
    if (path.includes('/git/commits/'))
      return route.fulfill({ json: { tree: { sha: 'tree' } } });
    if (path.endsWith('/git/commits'))
      return route.fulfill({ json: { sha: 'new' } });
    if (path.includes('/git/refs/heads/')) return route.fulfill({ json: {} });
    if (path.includes('/actions/'))
      return route.fulfill({ json: { total_count: 0 } });
    if (path.startsWith('/repos/')) return route.fulfill({ json: {} }); // token check
    return route.abort();
  });
  return files;
}

async function setUp(page: Page): Promise<void> {
  await page.goto('/#/setup');
  await page.getByLabel('Token').fill('test-token');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('combobox', { name: 'Search topics' }).fill('rea');
  await page.getByRole('option', { name: /react/ }).click();
  await page.getByRole('button', { name: 'Done' }).click();
}

const card = (page: Page, name: string) =>
  page.locator('.saved-item').filter({
    has: page.locator('.saved-name').getByText(name, { exact: true }),
  });

/** Open a card, if it is not open yet. Only one is open at a time. */
async function openCard(page: Page, name: string) {
  const summary = card(page, name).locator('.saved-summary');
  if ((await summary.getAttribute('aria-expanded')) === 'false')
    await summary.click();
}

const menu = async (page: Page, label: string, item: string) => {
  await page.getByRole('button', { name: label }).click();
  await page.getByRole('button', { name: item, exact: true }).click();
};
const paste = (page: Page) => menu(page, 'More actions', 'Paste verdicts');
const copyJson = (page: Page) =>
  menu(page, 'More for the picked repos', 'Copy JSON');

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (!found) throw new Error(`not laid out: ${String(locator)}`);
  return found;
};

const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);

test('saved repos sort by stars, show their trend, and export picked ones for evaluation', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 390, height: 844 });
  const files = await mockDataRepo(page);
  await setUp(page);
  await page.getByRole('link', { name: 'Saved' }).click();

  const items = page.locator('.saved-item');
  const names = items.locator('.saved-name');
  // Latest snapshot wins over the count at save time; no snapshot falls back to it.
  // Reviewed repos (acme/rising) sink below the unreviewed ones.
  await expect(names).toHaveText([
    'acme/falling',
    'acme/no-snapshot',
    'acme/small',
    'acme/rising',
  ]);
  await expect(items.locator('.saved-stars')).toHaveText([
    '★ 990',
    '★ 400',
    '★ 60',
    '★ 2,120',
  ]);
  const rising = items.filter({ hasText: 'acme/rising' });
  const falling = items.filter({ hasText: 'acme/falling' });
  await expect(rising.locator('.trend.up')).toHaveText('▲ +120/day');
  await expect(falling.locator('.trend.down')).toHaveText('▼ -10/day');
  // One snapshot or none: no trend to show.
  await expect(
    items.filter({ hasText: 'acme/small' }).locator('.trend'),
  ).toHaveCount(0);
  await expect(
    items.filter({ hasText: 'acme/no-snapshot' }).locator('.trend'),
  ).toHaveCount(0);

  // Reviewed state comes from the synced file.
  const stamp = (name: string) => card(page, name).locator('.stamp');
  await expect(stamp('acme/rising')).toHaveText('Reviewed');
  await expect(stamp('acme/small')).toHaveCount(0);

  // No bulk action shows until a repo is picked.
  const bar = page.getByRole('region', {
    name: 'Actions for the picked repos',
  });
  const picked = bar.locator('.pick-count');
  await expect(bar).toHaveCount(0);
  await page.getByRole('button', { name: 'Select unreviewed' }).click();
  await expect(picked).toHaveText('3 picked');
  await page
    .getByRole('checkbox', { name: 'Select acme/no-snapshot' })
    .uncheck();
  await expect(picked).toHaveText('2 picked');
  await page.screenshot({ path: 'test-results/saved-selected.png' });

  await copyJson(page);
  await expect(page.locator('.saved-notice')).toHaveText(
    'Copied 2 repos as JSON.',
  );
  const exported = JSON.parse(
    await page.evaluate(() => navigator.clipboard.readText()),
  ) as {
    instructions: string[];
    context: { exportedAt: string; interests: string[] };
    repos: Record<string, unknown>[];
  };
  expect(exported.instructions.join(' ')).toContain('Adopt');
  expect(exported.context.interests).toEqual(['react']);
  expect(Date.parse(exported.context.exportedAt)).not.toBeNaN();
  expect(exported.repos).toEqual([
    expect.objectContaining({
      name: 'acme/falling',
      url: 'https://github.com/acme/falling',
      description: 'About acme/falling',
      stars: 990,
      starsPerDay: -10,
      status: 'to-try',
    }),
    expect.objectContaining({
      name: 'acme/small',
      stars: 60,
      starsPerDay: null,
    }),
  ]);

  // Mark the exported ones reviewed; the selection clears, and the bar goes.
  await bar.getByRole('button', { name: 'Mark reviewed' }).click();
  await expect(bar).toHaveCount(0);
  await expect(stamp('acme/falling')).toHaveText('Reviewed');
  await expect(stamp('acme/small')).toHaveText('Reviewed');
  // They move down into the reviewed group, which is also by stars.
  await expect(names).toHaveText([
    'acme/no-snapshot',
    'acme/rising',
    'acme/falling',
    'acme/small',
  ]);

  // The opened card undoes it.
  await openCard(page, 'acme/small');
  await page.getByRole('checkbox', { name: 'Reviewed acme/small' }).uncheck();
  await expect(stamp('acme/small')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/saved-reviewed.png' });

  // The marks sync to the data repo.
  await expect
    .poll(
      () => {
        const saved = JSON.parse(files.get('state/saved.json') ?? '{}') as {
          saved: Record<string, { reviewed?: { value: boolean } }>;
        };
        return Object.fromEntries(
          Object.entries(saved.saved).map(([id, e]) => [id, e.reviewed?.value]),
        );
      },
      { timeout: 15_000 },
    )
    .toEqual({ '1': false, '2': true, '3': true, '4': undefined });

  // And survive a reload.
  await page.reload();
  await expect(stamp('acme/falling')).toHaveText('Reviewed');
  await expect(names).toHaveText([
    'acme/no-snapshot',
    'acme/small',
    'acme/rising',
    'acme/falling',
  ]);
});

test('the list starts high, and a short card opens for its actions (FR-021k)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  await setUp(page);
  await page.getByRole('link', { name: 'Saved' }).click();

  const first = page.locator('.saved-item').first();
  await expect(first).toBeVisible();
  const closed = await box(first);
  expect(closed.y).toBeLessThan(844 * 0.4);
  expect(closed.height).toBeLessThan(844 * 0.16);
  // Name and stars share a line, with the stars on the right.
  const name = await box(first.locator('.saved-name'));
  const stars = await box(first.locator('.saved-stars'));
  expect(Math.abs(stars.y - name.y)).toBeLessThanOrEqual(4);
  expect(closed.x + closed.width - (stars.x + stars.width)).toBeLessThanOrEqual(
    18,
  );
  // The checkbox is easy to hit, and hitting it does not open the card.
  const tick = await box(first.locator('.saved-check'));
  expect(Math.min(tick.width, tick.height)).toBeGreaterThanOrEqual(44);
  await first.locator('.saved-check').click();
  await expect(first.getByRole('checkbox')).toBeChecked();
  await expect(page.locator('.saved-details')).toHaveCount(0);

  await openCard(page, 'acme/falling');
  await expect(
    first.getByRole('link', { name: 'Open on GitHub' }),
  ).toHaveAttribute('href', 'https://github.com/acme/falling');
  // Not assessed, so there is no assessment to read.
  await expect(first.getByRole('link', { name: /assessment/ })).toHaveCount(0);
  // Opening another one closes it.
  await openCard(page, 'acme/small');
  await expect(page.locator('.saved-details')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/saved-open.png' });
  await noOverflow(page);
});

test('the search narrows the list, and picks outlive it (FR-021j)', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  await setUp(page);
  await page.getByRole('link', { name: 'Saved' }).click();
  const names = page.locator('.saved-item .saved-name');
  const search = page.getByRole('searchbox', { name: 'Search saved repos' });
  const filters = page.getByRole('group', { name: 'Filter by status' });
  await expect(names).toHaveCount(4);

  await search.fill('SMALL about');
  await expect(names).toHaveText(['acme/small']);
  await expect(filters.getByRole('button', { name: /^All/ })).toHaveText(
    'All 1',
  );
  await page.getByRole('checkbox', { name: 'Select acme/small' }).check();
  await search.fill('rising');
  await page.getByRole('checkbox', { name: 'Select acme/rising' }).check();
  const picked = page.locator('.pick-count');
  await expect(picked).toHaveText('2 picked 1 not shown');
  await page.screenshot({ path: 'test-results/saved-search.png' });
  await copyJson(page);
  const exported = JSON.parse(
    await page.evaluate(() => navigator.clipboard.readText()),
  ) as { repos: { name: string }[] };
  expect(exported.repos.map((r) => r.name)).toEqual([
    'acme/small',
    'acme/rising',
  ]);

  await search.fill('nothing like it');
  await expect(page.locator('.empty.filtered')).toHaveText(
    'No saved repo matches "nothing like it".',
  );
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(names).toHaveCount(4);
  await expect(picked).toHaveText('2 picked');
  await search.fill('x');
  await search.press('Escape');
  await expect(search).toHaveValue('');
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await expect(picked).toHaveCount(0);
});

for (const width of [320, 390, 1280])
  test(`the bar for picked repos fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await mockDataRepo(page);
    await setUp(page);
    await page.getByRole('link', { name: 'Saved' }).click();
    await page.getByRole('button', { name: 'Select unreviewed' }).click();
    const bar = page.locator('.pick-bar');
    const outer = await box(bar);
    const tabs = await box(page.locator('.tabs'));
    expect(outer.y + outer.height).toBeLessThanOrEqual(tabs.y + 1);
    const parts = await Promise.all(
      (await bar.locator('button:visible, .pick-count').all()).map(box),
    );
    expect(parts).toHaveLength(5);
    for (const [i, a] of parts.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(outer.x);
      expect(a.x + a.width).toBeLessThanOrEqual(outer.x + outer.width);
      for (const b of parts.slice(i + 1))
        expect(
          a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y,
        ).toBe(true);
    }
    // The menu opens above its button, inside the screen.
    const more = page.getByRole('button', {
      name: 'More for the picked repos',
    });
    await more.click();
    const open = await box(page.locator('.menu:popover-open'));
    expect(open.y + open.height).toBeLessThanOrEqual((await box(more)).y);
    expect(open.x).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: `test-results/saved-bar-${width}.png` });
    await page.keyboard.press('Escape');
    // The last card can be scrolled clear of the bar.
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const last = await box(page.locator('.saved-item').last());
    expect(last.y + last.height).toBeLessThanOrEqual(outer.y);
    await noOverflow(page);
  });

test('status and note edit inline on each row and sync as separate fields', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const files = await mockDataRepo(page);
  await setUp(page);
  await page.getByRole('link', { name: 'Saved' }).click();

  const small = card(page, 'acme/small');
  await openCard(page, 'acme/small');
  const status = page.getByRole('combobox', { name: 'Status of acme/small' });
  await expect(status).toHaveValue('to-try');
  await expect(status.locator('option')).toHaveText([
    'To try',
    'Tried',
    'Using',
    'Dropped',
  ]);
  await status.selectOption('using');
  await expect(status).toHaveValue('using');

  // No note yet: an "Add note" link, no note block.
  await expect(small.locator('.saved-note')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add note on acme/small' }).click();
  const textarea = page.getByRole('textbox', { name: 'Note for acme/small' });
  await expect(textarea).toBeFocused();
  // Escape cancels without saving.
  await textarea.fill('discarded');
  await textarea.press('Escape');
  await expect(textarea).toHaveCount(0);
  await expect(small.locator('.saved-note')).toHaveCount(0);

  await page.getByRole('button', { name: 'Add note on acme/small' }).click();
  await textarea.fill(
    '  Verdict: Trial - solid CLI, thin docs\nTry on the side project  ',
  );
  await page.screenshot({ path: 'test-results/saved-note-editing.png' });
  await small.getByRole('button', { name: 'Save note' }).click();
  await expect(small.locator('.saved-note')).toHaveText(
    'Verdict: Trial - solid CLI, thin docs\nTry on the side project',
  );
  await expect(
    page.getByRole('button', { name: 'Edit note on acme/small' }),
  ).toBeVisible();

  // Ctrl+Enter saves an edit.
  await page.getByRole('button', { name: 'Edit note on acme/small' }).click();
  await expect(textarea).toHaveValue(
    'Verdict: Trial - solid CLI, thin docs\nTry on the side project',
  );
  await textarea.fill('Verdict: Trial - solid CLI, thin docs');
  await textarea.press('Control+Enter');
  await expect(small.locator('.saved-note')).toHaveText(
    'Verdict: Trial - solid CLI, thin docs',
  );
  await page.screenshot({ path: 'test-results/saved-note.png' });

  // Both fields sync, each with its own timestamp; other repos are untouched.
  type Saved = {
    saved: Record<
      string,
      {
        note: { value: string; updatedAt: string };
        status: { value: string; updatedAt: string };
      }
    >;
  };
  await expect
    .poll(
      () => {
        const saved = JSON.parse(
          files.get('state/saved.json') ?? '{}',
        ) as Saved;
        return [saved.saved['1']?.status.value, saved.saved['1']?.note.value];
      },
      { timeout: 15_000 },
    )
    .toEqual(['using', 'Verdict: Trial - solid CLI, thin docs']);
  const synced = JSON.parse(files.get('state/saved.json') ?? '{}') as Saved;
  expect(synced.saved['1']?.note.updatedAt).not.toBe(
    synced.saved['1']?.status.updatedAt,
  );
  expect(synced.saved['2']?.note).toEqual({ value: '', updatedAt: t0 });

  // And survive a reload.
  await page.reload();
  await expect(small.locator('.seal')).toHaveText('Trial');
  await openCard(page, 'acme/small');
  await expect(status).toHaveValue('using');
  await expect(small.locator('.saved-note')).toHaveText(
    'Verdict: Trial - solid CLI, thin docs',
  );
});

test('a row with a note and the note editor lay out cleanly on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  await setUp(page);
  await page.getByRole('link', { name: 'Saved' }).click();

  const first = page.locator('.saved-item').first();
  await openCard(page, 'acme/falling');
  // The status and the reviewed box share a line.
  const select = await box(first.locator('.status-select'));
  const reviewed = await box(
    first.getByRole('checkbox', { name: /^Reviewed / }),
  );
  expect(
    Math.abs(select.y + select.height / 2 - (reviewed.y + reviewed.height / 2)),
  ).toBeLessThanOrEqual(2);
  expect(reviewed.x).toBeGreaterThan(select.x + select.width);

  await first.getByRole('button', { name: /^Add note on/ }).click();
  const textarea = first.locator('.note-editor textarea');
  const body = await first.locator('.saved-details').boundingBox();
  const area = await textarea.boundingBox();
  if (!body || !area) throw new Error('editor not laid out');
  // The editor fills the row's text column.
  expect(Math.abs(area.x - body.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(area.width - body.width)).toBeLessThanOrEqual(1);
  const save = await first
    .getByRole('button', { name: 'Save note' })
    .boundingBox();
  if (!save) throw new Error('save not laid out');
  expect(
    Math.abs(save.x + save.width - (body.x + body.width)),
  ).toBeLessThanOrEqual(1);

  // A long unbroken note wraps instead of overflowing.
  await textarea.fill('x'.repeat(300));
  await textarea.press('Control+Enter');
  const noteBox = await first.locator('.saved-note').boundingBox();
  if (!noteBox) throw new Error('note not laid out');
  expect(noteBox.x + noteBox.width).toBeLessThanOrEqual(
    body.x + body.width + 1,
  );
  await page.screenshot({ path: 'test-results/saved-mobile-note.png' });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

const verdictReply = [
  'Here is my evaluation of the four repos.',
  '',
  '| Name | Verdict | Reason |',
  '|---|---|---|',
  '| `acme/falling` | **Adopt** | Mature and well tested |',
  '| [acme/small](https://github.com/acme/small) | Skip | No releases in a year |',
  '| other/unknown | Trial | Not one of yours |',
].join('\n');

test('pasted verdicts fill notes, mark reviewed, and drop skips (FR-021d)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const files = await mockDataRepo(page);
  await setUp(page);
  await page.getByRole('link', { name: 'Saved' }).click();

  // An existing note keeps its own lines under the verdict.
  await openCard(page, 'acme/falling');
  await page.getByRole('button', { name: 'Add note on acme/falling' }).click();
  await page
    .getByRole('textbox', { name: 'Note for acme/falling' })
    .fill('Saw it on HN');
  await page.getByRole('button', { name: 'Save note' }).click();

  await paste(page);
  const panel = page.getByRole('dialog', { name: 'Paste verdicts' });
  const input = panel.getByRole('textbox');
  await expect(input).toBeFocused();
  const apply = panel.getByRole('button', { name: /^Apply/ });
  await expect(apply).toBeDisabled();

  await input.fill('just some prose, no table');
  await expect(panel.locator('.verdicts-hint')).toHaveText(
    /No verdict table found/,
  );

  await input.fill(verdictReply);
  const matched = panel.getByRole('list', { name: 'Matched verdicts' });
  await expect(matched.locator('li')).toHaveText([
    'acme/fallingAdoptMature and well tested',
    'acme/smallSkipNo releases in a year',
  ]);
  await expect(panel.locator('.verdicts-hint')).toHaveText(
    'Not in your saved list: other/unknown',
  );
  await expect(apply).toHaveText('Apply 2 verdicts');
  await page.screenshot({ path: 'test-results/saved-verdicts-preview.png' });

  await apply.click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator('.saved-notice')).toHaveText('Applied 2 verdicts.');

  const status = (name: string) =>
    page.getByRole('combobox', { name: `Status of ${name}` });
  const note = page.locator('.saved-note');
  await openCard(page, 'acme/falling');
  await expect(note).toHaveText(
    'Verdict: Adopt - Mature and well tested\nSaw it on HN',
  );
  await expect(card(page, 'acme/falling').locator('.seal')).toHaveText('Adopt');
  // Skip drops; Adopt leaves the status alone.
  await expect(status('acme/falling')).toHaveValue('to-try');
  await openCard(page, 'acme/small');
  await expect(note).toHaveText('Verdict: Skip - No releases in a year');
  await expect(card(page, 'acme/small').locator('.seal')).toHaveText('Skip');
  await expect(status('acme/small')).toHaveValue('dropped');
  // Both are reviewed now, so they sink below the unreviewed one.
  await expect(page.locator('.saved-item .saved-name')).toHaveText([
    'acme/no-snapshot',
    'acme/rising',
    'acme/falling',
    'acme/small',
  ]);
  await page.screenshot({ path: 'test-results/saved-verdicts-applied.png' });

  // A second paste replaces the verdict line instead of stacking another.
  await paste(page);
  await panel
    .getByRole('textbox')
    .fill('| acme/falling | Watch | Wait for 1.0 |');
  await panel.getByRole('button', { name: 'Apply 1 verdict' }).click();
  await expect(page.locator('.saved-notice')).toHaveText('Applied 1 verdict.');
  await openCard(page, 'acme/falling');
  await expect(note).toHaveText('Verdict: Watch - Wait for 1.0\nSaw it on HN');

  // Cancel and Escape close the panel without changes.
  await paste(page);
  await panel.getByRole('textbox').fill('| acme/rising | Skip | x |');
  await panel.getByRole('textbox').press('Escape');
  await expect(panel).toHaveCount(0);
  await openCard(page, 'acme/rising');
  await expect(status('acme/rising')).toHaveValue('to-try');

  await expect
    .poll(
      () => {
        const saved = JSON.parse(files.get('state/saved.json') ?? '{}') as {
          saved: Record<
            string,
            {
              note: { value: string };
              status: { value: string };
              reviewed?: { value: boolean };
            }
          >;
        };
        const pick = (id: string) => {
          const e = saved.saved[id];
          return [e?.note.value, e?.status.value, e?.reviewed?.value];
        };
        return [pick('1'), pick('2')];
      },
      { timeout: 15_000 },
    )
    .toEqual([
      ['Verdict: Skip - No releases in a year', 'dropped', true],
      ['Verdict: Watch - Wait for 1.0\nSaw it on HN', 'to-try', true],
    ]);
});

test('the paste verdicts sheet lays out cleanly on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  await setUp(page);
  await page.getByRole('link', { name: 'Saved' }).click();

  await paste(page);
  const panel = page.getByRole('dialog', { name: 'Paste verdicts' });
  await panel.getByRole('textbox').fill(
    [
      verdictReply,
      // Long enough that the sheet has to scroll.
      ...['falling', 'small', 'rising', 'no-snapshot'].map(
        (name) => `| acme/${name} | Watch | ${'A long reason. '.repeat(20)} |`,
      ),
    ].join('\n'),
  );
  // It stands on the bottom of the screen, and Apply is in view however long the reasons are.
  const sheet = await box(panel);
  const apply = panel.getByRole('button', { name: /^Apply/ });
  const button = await box(apply);
  expect(sheet.width).toBe(390);
  expect(sheet.y).toBeGreaterThan(0);
  expect(Math.abs(sheet.y + sheet.height - 844)).toBeLessThanOrEqual(1);
  expect(await panel.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(
    true,
  );
  expect(button.y + button.height).toBeLessThanOrEqual(844);
  await page.screenshot({ path: 'test-results/saved-verdicts-mobile.png' });
  await noOverflow(page);
});

test('removing a saved repo records a skip with its star gain, and can be undone (FR-019a)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const files = await mockDataRepo(page);
  files.set(
    'state/swipes.json',
    JSON.stringify({
      version: 1,
      swipes: {
        '3': {
          action: 'save',
          at: t0,
          matchedTags: ['react'],
          gainAtSkip: null,
        },
      },
    }),
  );
  await setUp(page);
  await page.getByRole('link', { name: 'Saved' }).click();

  const names = page.locator('.saved-item .saved-name');
  const notice = page.locator('.saved-notice');
  await page.getByRole('checkbox', { name: 'Select acme/rising' }).check();
  await openCard(page, 'acme/rising');
  await page.getByRole('button', { name: 'Remove acme/rising' }).click();
  await expect(names).toHaveText([
    'acme/falling',
    'acme/no-snapshot',
    'acme/small',
  ]);
  await expect(notice).toHaveText('Removed acme/rising. Undo');
  // A removed repo leaves the selection too.
  await expect(page.locator('.pick-bar')).toHaveCount(0);
  // The receptionist does not stand in front of the message.
  const text = await box(notice.locator('span'));
  expect(
    await page.evaluate(
      ([x, y]) =>
        document.elementFromPoint(x, y)?.closest('.saved-notice') !== null,
      [text.x + 20, text.y + text.height / 2] as const,
    ),
  ).toBe(true);
  await page.screenshot({ path: 'test-results/saved-removed.png' });

  // Undo puts it back where it was.
  await notice.getByRole('button', { name: 'Undo' }).click();
  await expect(notice).toHaveText('Restored acme/rising.');
  await expect(names).toHaveText([
    'acme/falling',
    'acme/no-snapshot',
    'acme/small',
    'acme/rising',
  ]);

  await openCard(page, 'acme/rising');
  await page.getByRole('button', { name: 'Remove acme/rising' }).click();
  await expect(names).not.toContainText(['acme/rising']);

  type Synced = {
    saved: { saved: Record<string, { removed: { value: boolean } }> };
    swipes: { swipes: Record<string, unknown> };
  };
  const synced = (): Synced => ({
    saved: JSON.parse(files.get('state/saved.json') ?? '{}') as Synced['saved'],
    swipes: JSON.parse(
      files.get('state/swipes.json') ?? '{}',
    ) as Synced['swipes'],
  });
  // Treated as skipped: the card's tags and the gain at removal, 7 x the last day's +120.
  await expect
    .poll(() => synced().swipes.swipes['3'], { timeout: 15_000 })
    .toEqual(
      expect.objectContaining({
        action: 'skip',
        matchedTags: ['react'],
        gainAtSkip: 840,
      }),
    );
  expect(synced().saved.saved['3']?.removed.value).toBe(true);
  expect(synced().saved.saved['2']?.removed.value).toBe(false);

  // Stays removed after a reload.
  await page.reload();
  await expect(names).toHaveText([
    'acme/falling',
    'acme/no-snapshot',
    'acme/small',
  ]);
});

test('removing the last saved repo still offers undo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const files = await mockDataRepo(page);
  const all = JSON.parse(files.get('state/saved.json') ?? '{}') as {
    saved: Record<string, unknown>;
  };
  files.set(
    'state/saved.json',
    JSON.stringify({ version: 1, saved: { '1': all.saved['1'] } }),
  );
  await setUp(page);
  await page.getByRole('link', { name: 'Saved' }).click();

  await openCard(page, 'acme/small');
  await page.getByRole('button', { name: 'Remove acme/small' }).click();
  await expect(page.locator('.empty')).toHaveText(/Nothing saved yet/);
  const notice = page.locator('.saved-notice');
  await expect(notice).toHaveText('Removed acme/small. Undo');
  await page.screenshot({ path: 'test-results/saved-removed-last.png' });
  await notice.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.saved-item .saved-name')).toHaveText([
    'acme/small',
  ]);
});

/** acme/falling (2) is archived upstream, acme/no-snapshot (4) is gone, acme/small (1) was tried. */
async function withRepoStatus(files: Map<string, string>): Promise<void> {
  files.set(
    'meta/repo-status.json',
    JSON.stringify({
      version: 1,
      repos: {
        '1': { isArchived: false, unavailable: false },
        '2': { isArchived: true, unavailable: false },
        '3': { isArchived: false, unavailable: false },
        '4': { isArchived: false, unavailable: true },
      },
    }),
  );
  const saved = JSON.parse(files.get('state/saved.json') ?? '{}') as {
    saved: Record<string, { status: { value: string; updatedAt: string } }>;
  };
  const small = saved.saved['1'];
  if (small) small.status = { value: 'tried', updatedAt: t0 };
  files.set('state/saved.json', JSON.stringify(saved));
}

test('archived and unavailable repos are badged, and the list filters by status (T042)', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 390, height: 844 });
  const files = await mockDataRepo(page);
  await withRepoStatus(files);
  await setUp(page);
  await page.getByRole('link', { name: 'Saved' }).click();

  const row = (name: string) => card(page, name);
  await expect(row('acme/falling').locator('.badge.archived')).toHaveText(
    'Archived',
  );
  await expect(
    row('acme/no-snapshot').locator('.badge.unavailable'),
  ).toHaveText('Unavailable');
  await expect(row('acme/small').locator('.badge')).toHaveCount(0);
  await expect(row('acme/rising').locator('.badge')).toHaveCount(0);

  const filters = page.getByRole('group', { name: 'Filter by status' });
  await expect(filters.getByRole('button')).toHaveText([
    'All 4',
    'To try 3',
    'Tried 1',
    'Using 0',
    'Dropped 0',
  ]);
  await expect(filters.getByRole('button', { name: /^All/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.screenshot({ path: 'test-results/saved-badges.png' });

  // The export reports the current archived flag, not the one at save time.
  await page.getByRole('checkbox', { name: 'Select acme/falling' }).check();
  await copyJson(page);
  const exported = JSON.parse(
    await page.evaluate(() => navigator.clipboard.readText()),
  ) as { repos: { name: string; archived: boolean }[] };
  expect(exported.repos).toEqual([
    expect.objectContaining({ name: 'acme/falling', archived: true }),
  ]);

  const names = page.locator('.saved-item .saved-name');
  await filters.getByRole('button', { name: /^Tried/ }).click();
  await expect(names).toHaveText(['acme/small']);
  // Picks outlive the filter, and select all adds only what is shown.
  const picked = page.locator('.pick-count');
  await expect(picked).toHaveText('1 picked 1 not shown');
  await menu(page, 'More for the picked repos', 'Select all shown');
  await expect(picked).toHaveText('2 picked 1 not shown');
  expect(page.url()).toContain('status=tried');

  // The filter survives a reload.
  await page.reload();
  await expect(names).toHaveText(['acme/small']);
  await expect(filters.getByRole('button', { name: /^Tried/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await filters.getByRole('button', { name: /^Using/ }).click();
  await expect(names).toHaveCount(0);
  await expect(page.locator('.empty.filtered')).toHaveText(
    'No repos are marked using.',
  );
  await page.screenshot({ path: 'test-results/saved-filter-empty.png' });

  // A status change moves the repo between filters right away.
  await filters.getByRole('button', { name: /^To try/ }).click();
  await expect(names).toHaveText([
    'acme/falling',
    'acme/no-snapshot',
    'acme/rising',
  ]);
  await openCard(page, 'acme/falling');
  await page
    .getByRole('combobox', { name: 'Status of acme/falling' })
    .selectOption('using');
  await expect(names).toHaveText(['acme/no-snapshot', 'acme/rising']);
  await expect(filters.getByRole('button')).toHaveText([
    'All 4',
    'To try 2',
    'Tried 1',
    'Using 1',
    'Dropped 0',
  ]);
  await page.screenshot({ path: 'test-results/saved-filter.png' });

  await filters.getByRole('button', { name: /^All/ }).click();
  await expect(names).toHaveCount(4);
  expect(page.url()).not.toContain('status=');
});

test('the filters stay on one row, and marks stay inside their cards', async ({
  page,
}) => {
  const files = await mockDataRepo(page);
  await withRepoStatus(files);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    if (width === 390) {
      await setUp(page);
      await page.getByRole('link', { name: 'Saved' }).click();
    }
    const ribbons = page.locator('.filter-ribbon');
    await expect(ribbons).toHaveCount(5);
    const boxes = await Promise.all((await ribbons.all()).map(box));
    expect(new Set(boxes.map((b) => Math.round(b.y))).size).toBe(1);
    // A narrow phone scrolls the row to the last one.
    const last = ribbons.last();
    await last.scrollIntoViewIfNeeded();
    const end = await box(last);
    // The browser rounds the scroll position, so allow a part of a pixel.
    expect(end.x + end.width).toBeLessThan(width + 1);
    for (const item of await page.locator('.saved-item').all()) {
      const outer = await box(item);
      for (const mark of await item
        .locator('.trend, .badge, .stamp, .saved-stars')
        .all()) {
        const b = await box(mark);
        expect(b.x + b.width).toBeLessThanOrEqual(outer.x + outer.width);
        expect(b.height).toBeLessThanOrEqual(32); // not wrapped onto two lines
      }
    }
    await page.screenshot({ path: `test-results/saved-filter-${width}.png` });
    await noOverflow(page);
  }
});
