import { expect, test, type Page } from '@playwright/test';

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
  const names = items.locator('.saved-head a');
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
  const reviewedBtn = (name: string) =>
    page.getByRole('button', { name: `Reviewed ${name}` });
  await expect(reviewedBtn('acme/rising')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(reviewedBtn('acme/small')).toHaveAttribute(
    'aria-pressed',
    'false',
  );

  const copy = page.getByRole('button', { name: 'Copy JSON' });
  const markReviewed = page.getByRole('button', {
    name: 'Mark reviewed',
    exact: true,
  });
  await expect(copy).toBeDisabled();
  await expect(markReviewed).toBeDisabled();

  await page.getByRole('button', { name: 'Select unreviewed' }).click();
  await expect(page.locator('.select-all')).toHaveText('3 selected');
  await expect(page.locator('.select-all input')).toHaveJSProperty(
    'indeterminate',
    true,
  );
  await page
    .getByRole('checkbox', { name: 'Select acme/no-snapshot' })
    .uncheck();
  await expect(page.locator('.select-all')).toHaveText('2 selected');
  await page.screenshot({ path: 'test-results/saved-selected.png' });

  await copy.click();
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

  // Mark the exported ones reviewed; the selection clears.
  await markReviewed.click();
  await expect(page.locator('.select-all')).toHaveText('Select all');
  await expect(reviewedBtn('acme/falling')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(reviewedBtn('acme/small')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(falling).toHaveClass(/reviewed/);
  // They move down into the reviewed group, which is also by stars.
  await expect(names).toHaveText([
    'acme/no-snapshot',
    'acme/rising',
    'acme/falling',
    'acme/small',
  ]);

  // Per-item toggle undoes it.
  await reviewedBtn('acme/small').click();
  await expect(reviewedBtn('acme/small')).toHaveAttribute(
    'aria-pressed',
    'false',
  );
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
  await expect(reviewedBtn('acme/falling')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(names).toHaveText([
    'acme/no-snapshot',
    'acme/small',
    'acme/rising',
    'acme/falling',
  ]);
});

test('saved list toolbar and rows are laid out cleanly on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  await setUp(page);
  await page.getByRole('link', { name: 'Saved' }).click();

  const first = page.locator('.saved-item').first();
  await expect(first).toBeVisible();
  // The select-all box lines up with the row boxes below it.
  const all = await page.locator('.select-all input').boundingBox();
  const row = await first.locator('.saved-check').boundingBox();
  if (!all || !row) throw new Error('checkboxes not laid out');
  expect(Math.abs(all.x - row.x)).toBeLessThanOrEqual(1);
  // Stars sit on the name's row, right-aligned inside the card.
  const card = await first.boundingBox();
  const stars = await first.locator('.saved-stars').boundingBox();
  const name = await first.locator('.saved-head a').boundingBox();
  if (!card || !stars || !name) throw new Error('row not laid out');
  expect(card.x + card.width - (stars.x + stars.width)).toBeLessThanOrEqual(18);
  expect(Math.abs(stars.y - name.y)).toBeLessThanOrEqual(4);
  // Nothing overflows horizontally.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('status and note edit inline on each row and sync as separate fields', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const files = await mockDataRepo(page);
  await setUp(page);
  await page.getByRole('link', { name: 'Saved' }).click();

  const small = page.locator('.saved-item').filter({ hasText: 'acme/small' });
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
  const foot = first.locator('.saved-foot');
  // Trend on the left; status and reviewed together on the right, on one line.
  const trend = await foot.locator('.trend').boundingBox();
  const select = await foot.locator('.status-select').boundingBox();
  const toggle = await foot.locator('.reviewed-toggle').boundingBox();
  const card = await first.boundingBox();
  if (!trend || !select || !toggle || !card)
    throw new Error('foot not laid out');
  expect(
    Math.abs(select.y + select.height / 2 - (toggle.y + toggle.height / 2)),
  ).toBeLessThanOrEqual(2);
  expect(Math.abs(select.height - toggle.height)).toBeLessThanOrEqual(1);
  expect(select.x).toBeGreaterThan(trend.x + trend.width);
  expect(toggle.x).toBeGreaterThan(select.x + select.width);
  expect(card.x + card.width - (toggle.x + toggle.width)).toBeLessThanOrEqual(
    18,
  );

  // Add note on the left, Remove on the right, on one line.
  const addNote = await first
    .getByRole('button', { name: /^Add note on/ })
    .boundingBox();
  const remove = await first
    .getByRole('button', { name: /^Remove / })
    .boundingBox();
  if (!addNote || !remove) throw new Error('actions not laid out');
  expect(Math.abs(addNote.y - remove.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(addNote.x - trend.x)).toBeLessThanOrEqual(1);
  expect(
    Math.abs(remove.x + remove.width - (toggle.x + toggle.width)),
  ).toBeLessThanOrEqual(1);

  await first.getByRole('button', { name: /^Add note on/ }).click();
  const textarea = first.locator('.note-editor textarea');
  const body = await first.locator('.saved-body').boundingBox();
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
  await page.getByRole('button', { name: 'Add note on acme/falling' }).click();
  await page
    .getByRole('textbox', { name: 'Note for acme/falling' })
    .fill('Saw it on HN');
  await page.getByRole('button', { name: 'Save note' }).click();

  await page.getByRole('button', { name: 'Paste verdicts' }).click();
  const panel = page.getByRole('region', { name: 'Paste verdicts' });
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

  const row = (name: string) =>
    page.locator('.saved-item').filter({ hasText: name });
  await expect(row('acme/falling').locator('.saved-note')).toHaveText(
    'Verdict: Adopt - Mature and well tested\nSaw it on HN',
  );
  await expect(row('acme/small').locator('.saved-note')).toHaveText(
    'Verdict: Skip - No releases in a year',
  );
  // Skip drops; Adopt leaves the status alone.
  await expect(
    page.getByRole('combobox', { name: 'Status of acme/small' }),
  ).toHaveValue('dropped');
  await expect(
    page.getByRole('combobox', { name: 'Status of acme/falling' }),
  ).toHaveValue('to-try');
  // Both are reviewed now, so they sink below the unreviewed one.
  await expect(page.locator('.saved-item .saved-head a')).toHaveText([
    'acme/no-snapshot',
    'acme/rising',
    'acme/falling',
    'acme/small',
  ]);
  await page.screenshot({ path: 'test-results/saved-verdicts-applied.png' });

  // A second paste replaces the verdict line instead of stacking another.
  await page.getByRole('button', { name: 'Paste verdicts' }).click();
  await panel
    .getByRole('textbox')
    .fill('| acme/falling | Watch | Wait for 1.0 |');
  await panel.getByRole('button', { name: 'Apply 1 verdict' }).click();
  await expect(page.locator('.saved-notice')).toHaveText('Applied 1 verdict.');
  await expect(row('acme/falling').locator('.saved-note')).toHaveText(
    'Verdict: Watch - Wait for 1.0\nSaw it on HN',
  );

  // Cancel and Escape close the panel without changes.
  await page.getByRole('button', { name: 'Paste verdicts' }).click();
  await panel.getByRole('textbox').fill('| acme/rising | Skip | x |');
  await panel.getByRole('textbox').press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(
    page.getByRole('combobox', { name: 'Status of acme/rising' }),
  ).toHaveValue('to-try');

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

test('the paste verdicts panel lays out cleanly on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  await setUp(page);
  await page.getByRole('link', { name: 'Saved' }).click();

  // The button sits on the title's row, at the right edge of the content.
  const title = await page
    .getByRole('heading', { name: 'Saved' })
    .boundingBox();
  const open = page.getByRole('button', { name: 'Paste verdicts' });
  const button = await open.boundingBox();
  const list = await page.locator('.saved-list').boundingBox();
  if (!title || !button || !list) throw new Error('header not laid out');
  expect(
    Math.abs(button.x + button.width - (list.x + list.width)),
  ).toBeLessThanOrEqual(1);
  expect(button.y).toBeLessThan(title.y + title.height);
  expect(button.y + button.height).toBeGreaterThan(title.y);

  await open.click();
  const panel = page.getByRole('region', { name: 'Paste verdicts' });
  await panel
    .getByRole('textbox')
    .fill(
      verdictReply.replace(
        'Mature and well tested',
        'A much longer reason that has to wrap onto a second line on a phone',
      ),
    );
  const box = await panel.boundingBox();
  const area = await panel.getByRole('textbox').boundingBox();
  const apply = await panel
    .getByRole('button', { name: /^Apply/ })
    .boundingBox();
  if (!box || !area || !apply) throw new Error('panel not laid out');
  // Same width as the list, textarea fills it, Apply is right-aligned inside.
  expect(Math.abs(box.x - list.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.width - list.width)).toBeLessThanOrEqual(1);
  expect(
    Math.abs(box.x + box.width - (area.x + area.width) - (area.x - box.x)),
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs(box.x + box.width - (apply.x + apply.width) - (area.x - box.x)),
  ).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'test-results/saved-verdicts-mobile.png' });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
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

  const names = page.locator('.saved-item .saved-head a');
  const notice = page.locator('.saved-notice');
  await page.getByRole('checkbox', { name: 'Select acme/rising' }).check();
  await page.getByRole('button', { name: 'Remove acme/rising' }).click();
  await expect(names).toHaveText([
    'acme/falling',
    'acme/no-snapshot',
    'acme/small',
  ]);
  await expect(notice).toHaveText('Removed acme/rising. Undo');
  // A removed repo leaves the selection too.
  await expect(page.locator('.select-all')).toHaveText('Select all');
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

  await page.getByRole('button', { name: 'Remove acme/small' }).click();
  await expect(page.locator('.empty')).toHaveText(/Nothing saved yet/);
  const notice = page.locator('.saved-notice');
  await expect(notice).toHaveText('Removed acme/small. Undo');
  await page.screenshot({ path: 'test-results/saved-removed-last.png' });
  await notice.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.saved-item .saved-head a')).toHaveText([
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

  const row = (name: string) =>
    page.locator('.saved-item').filter({ hasText: name });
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
  await page.getByRole('button', { name: 'Copy JSON' }).click();
  const exported = JSON.parse(
    await page.evaluate(() => navigator.clipboard.readText()),
  ) as { repos: { name: string; archived: boolean }[] };
  expect(exported.repos).toEqual([
    expect.objectContaining({ name: 'acme/falling', archived: true }),
  ]);

  const names = page.locator('.saved-item .saved-head a');
  await filters.getByRole('button', { name: /^Tried/ }).click();
  await expect(names).toHaveText(['acme/small']);
  // Changing the filter clears the selection, and select all only takes what is shown.
  await expect(page.locator('.select-all')).toHaveText('Select all');
  await page.locator('.select-all input').check();
  await expect(page.locator('.select-all')).toHaveText('1 selected');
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
  await expect(page.locator('.select-all input')).toBeDisabled();
  await page.screenshot({ path: 'test-results/saved-filter-empty.png' });

  // A status change moves the repo between filters right away.
  await filters.getByRole('button', { name: /^To try/ }).click();
  await expect(names).toHaveText([
    'acme/falling',
    'acme/no-snapshot',
    'acme/rising',
  ]);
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

test('filter chips and badges lay out cleanly on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const files = await mockDataRepo(page);
  await withRepoStatus(files);
  await setUp(page);
  await page.getByRole('link', { name: 'Saved' }).click();

  const chips = page.locator('.filter-chip');
  await expect(chips).toHaveCount(5);
  // All five chips fit on one line inside the content width, with room to spare for wider
  // system fonts (Linux/Android), spread edge to edge.
  const list = await page.locator('.saved-list').boundingBox();
  const boxes = await Promise.all(
    (await chips.all()).map((c) => c.boundingBox()),
  );
  if (!list || boxes.some((b) => !b)) throw new Error('chips not laid out');
  const [first, last] = [boxes[0], boxes.at(-1)];
  if (!first || !last) throw new Error('chips not laid out');
  expect(Math.abs(first.x - list.x)).toBeLessThanOrEqual(1);
  expect(
    Math.abs(last.x + last.width - (list.x + list.width)),
  ).toBeLessThanOrEqual(1);
  const used = boxes.reduce((sum, b) => sum + (b?.width ?? 0), 0) + 4 * 4; // 0.25rem gaps
  expect(used).toBeLessThanOrEqual(list.width - 20);
  for (const b of boxes)
    expect(Math.abs((b?.y ?? 0) - first.y)).toBeLessThanOrEqual(1);

  // A badge sits on the name's line and the stars stay right-aligned.
  const falling = page
    .locator('.saved-item')
    .filter({ hasText: 'acme/falling' });
  const name = await falling.locator('.saved-head a').boundingBox();
  const badge = await falling.locator('.badge.archived').boundingBox();
  const starsBox = await falling.locator('.saved-stars').boundingBox();
  const card = await falling.boundingBox();
  if (!name || !badge || !starsBox || !card)
    throw new Error('row not laid out');
  expect(badge.x).toBeGreaterThan(name.x + name.width);
  expect(
    Math.abs(badge.y + badge.height / 2 - (name.y + name.height / 2)),
  ).toBeLessThanOrEqual(3);
  expect(badge.x + badge.width).toBeLessThan(starsBox.x);
  expect(
    card.x + card.width - (starsBox.x + starsBox.width),
  ).toBeLessThanOrEqual(18);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  // On a narrower phone the chips wrap instead of overflowing.
  await page.setViewportSize({ width: 320, height: 700 });
  const group = await page.locator('.status-filter').boundingBox();
  const narrowList = await page.locator('.saved-list').boundingBox();
  if (!group || !narrowList) throw new Error('filter not laid out');
  expect(group.x + group.width).toBeLessThanOrEqual(
    narrowList.x + narrowList.width + 1,
  );
  for (const chip of await chips.all()) {
    const b = await chip.boundingBox();
    expect((b?.x ?? 0) + (b?.width ?? 0)).toBeLessThanOrEqual(
      narrowList.x + narrowList.width + 1,
    );
  }
  // Toolbar buttons stay on one line, and row controls stay inside their cards.
  const copyBox = await page
    .getByRole('button', { name: 'Copy JSON' })
    .boundingBox();
  const markBox = await page
    .getByRole('button', { name: 'Mark reviewed', exact: true })
    .boundingBox();
  expect(markBox?.height).toBe(copyBox?.height);
  for (const item of await page.locator('.saved-item').all()) {
    const cardBox = await item.boundingBox();
    for (const control of await item
      .locator('.trend, .status-select, .reviewed-toggle')
      .all()) {
      const b = await control.boundingBox();
      expect((b?.x ?? 0) + (b?.width ?? 0)).toBeLessThanOrEqual(
        (cardBox?.x ?? 0) + (cardBox?.width ?? 0),
      );
      expect(b?.height).toBeLessThanOrEqual(30); // not wrapped onto two lines
    }
  }
  await page.screenshot({ path: 'test-results/saved-filter-320.png' });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
});
