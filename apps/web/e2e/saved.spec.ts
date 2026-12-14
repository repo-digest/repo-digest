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
