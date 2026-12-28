import { expect, test, type Page } from '@playwright/test';

const today = new Date().toLocaleDateString('en-CA', {
  timeZone: 'Asia/Singapore',
});

const card = (id: number, isWildcard = false) => ({
  repo: {
    id,
    nodeId: `n${id}`,
    nameWithOwner: `acme/repo-${id}`,
    description: `Repo ${id}`,
    primaryLanguage: 'TypeScript',
    topics: ['react'],
    dependencies: [],
    isArchived: false,
    stars: 100,
  },
  summary: `Repo ${id}`,
  sightings: [
    { source: 'github-trending', signal: { kind: 'rank', value: id } },
  ],
  gain: { value: 50, basisDays: 7 },
  matchedTags: isWildcard ? [] : ['react'],
  isWildcard,
  score: 1,
});

const digest = {
  version: 1,
  date: today,
  generatedAt: new Date().toISOString(),
  cards: [card(1), card(2, true)],
  // 10 tag matches, then the off-tag tail.
  extraCards: Array.from({ length: 12 }, (_, i) => card(101 + i, i >= 10)),
  failedSources: [],
};

interface Served {
  digest: object;
  etag: string;
  /** Full digest downloads (not 304s). */
  downloads: number;
}

/** A data repo that serves today's digest (honouring If-None-Match) and accepts sync commits. */
async function mockDataRepo(
  page: Page,
  served: Served = { digest, etag: '"v1"', downloads: 0 },
): Promise<Served> {
  await page.route('https://api.github.com/**', (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path === '/search/topics')
      return route.fulfill({
        json: { items: [{ name: 'react', short_description: null }] },
      });
    if (path.endsWith(`/contents/digests/${today}.json`)) {
      if (req.headers()['if-none-match'] === served.etag)
        return route.fulfill({ status: 304, headers: { etag: served.etag } });
      served.downloads++;
      return route.fulfill({
        headers: {
          etag: served.etag,
          'access-control-expose-headers': 'ETag',
        },
        body: JSON.stringify(served.digest),
      });
    }
    if (path.includes('/contents/'))
      return route.fulfill({ status: 404, body: '' });
    if (path.includes('/git/ref/heads/'))
      return route.fulfill({ json: { object: { sha: 'head' } } });
    if (path.includes('/git/commits/'))
      return route.fulfill({ json: { tree: { sha: 'tree' } } });
    if (path.endsWith('/git/trees') || path.endsWith('/git/commits'))
      return route.fulfill({ json: { sha: 'new' } });
    if (path.includes('/git/refs/heads/')) return route.fulfill({ json: {} });
    if (path.includes('/actions/'))
      return route.fulfill({ json: { total_count: 0 } });
    if (path.startsWith('/repos/')) return route.fulfill({ json: {} }); // token check
    return route.abort();
  });
  return served;
}

async function setUp(page: Page): Promise<void> {
  await page.goto('/#/setup');
  await page.getByLabel('Token').fill('test-token');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('combobox', { name: 'Search topics' }).fill('rea');
  await page.getByRole('option', { name: /react/ }).click();
  await page.getByRole('button', { name: 'Done' }).click();
}

test('after the daily cards, the user can ask for more, 10 at a time', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  await setUp(page);

  const left = page.locator('.stack-count');
  const title = page.locator('.card-title');
  const more = page.getByRole('button', { name: /^Show \d+ more/ });
  const skip = page.getByRole('button', { name: 'Skip', exact: true });

  await expect(left).toHaveText('2 left');
  // +50 stars a week is a rank D quest.
  await expect(page.getByRole('img', { name: 'Rank D quest' })).toBeVisible();
  await expect(more).toHaveCount(0); // only offered once today's cards are done
  await skip.click();
  await skip.click();
  await expect(page.getByText('All done for today.')).toBeVisible();
  await expect(more).toHaveText('Show 10 more');

  await page.screenshot({ path: 'test-results/more-cards-done.png' });
  const button = await more.boundingBox();
  if (!button) throw new Error('Show more not laid out');
  expect(Math.abs(button.x + button.width / 2 - 390 / 2)).toBeLessThanOrEqual(
    1,
  );

  // The tab bar is centered too.
  const first = await page.getByRole('link', { name: 'Today' }).boundingBox();
  const last = await page.getByRole('link', { name: 'Tags' }).boundingBox();
  if (!first || !last) throw new Error('tabs not laid out');
  expect(Math.abs(first.x - (390 - (last.x + last.width)))).toBeLessThanOrEqual(
    1,
  );

  await more.click();
  await expect(left).toHaveText('10 left');
  await expect(title).toHaveText('acme/repo-101');
  await expect(page.getByText("Doesn't match your tags")).toHaveCount(0);

  // Revealed cards survive a reload.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const open = indexedDB.open('keyval-store');
            open.onsuccess = () => {
              const get = open.result
                .transaction('keyval')
                .objectStore('keyval')
                .get('repo-digest/state/v1');
              get.onsuccess = () =>
                resolve(get.result?.revealedExtra?.count ?? 0);
            };
          }),
      ),
    )
    .toBe(10);
  await page.reload();
  await expect(left).toHaveText('10 left');

  for (let i = 0; i < 10; i++) await skip.click();
  await expect(more).toHaveText('Show 2 more outside your tags');
  await more.click();
  await expect(left).toHaveText('2 left');
  await expect(title).toHaveText('acme/repo-111');
  await expect(page.getByText("Doesn't match your tags")).toBeVisible();
  await expect(page.locator('.stack-top')).toHaveCSS('opacity', '1');
  await page.screenshot({ path: 'test-results/more-cards-offtag.png' });
  await skip.click();
  await skip.click();
  await expect(page.getByText('All done for today.')).toBeVisible();
  await expect(more).toHaveCount(0);
});

test('a digest rebuilt later the same day replaces the cached one', async ({
  page,
}) => {
  const served = await mockDataRepo(page, {
    digest: { ...digest, extraCards: undefined }, // this morning's, before extra cards existed
    etag: '"morning"',
    downloads: 0,
  });
  await setUp(page);
  const left = page.locator('.stack-count');
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await expect(left).toHaveText('2 left');
  await skip.click();
  await skip.click();
  await expect(page.getByText('All done for today.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Show/ })).toHaveCount(0);

  // Wait until both swipes are stored, so the reload can't race them.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const open = indexedDB.open('keyval-store');
            open.onsuccess = () => {
              const get = open.result
                .transaction('keyval')
                .objectStore('keyval')
                .get('repo-digest/state/v1');
              get.onsuccess = () =>
                resolve(Object.keys(get.result?.swipes?.swipes ?? {}).length);
            };
          }),
      ),
    )
    .toBe(2);

  // The digest is rebuilt; reopening the app picks it up.
  served.digest = digest;
  served.etag = '"rebuilt"';
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Show 10 more' }),
  ).toBeVisible();

  // An unchanged digest is not downloaded again.
  const downloads = served.downloads;
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Show 10 more' }),
  ).toBeVisible();
  await expect(page.locator('.sync')).toHaveText('');
  expect(served.downloads).toBe(downloads);
});
