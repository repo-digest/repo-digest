import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

/** The Live2D model is licensed and local-only (gitignored), so CI runs without it. */
const hasLive2D = existsSync(
  new URL('../public/live2d/mao/mao_pro.model3.json', import.meta.url),
);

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

/** Today's digest has a plain card and then a wildcard. */
async function mockDataRepo(page: Page): Promise<void> {
  const digest = {
    version: 1,
    date: today,
    generatedAt: new Date().toISOString(),
    cards: [card(1), card(2, true)],
    extraCards: [],
    failedSources: [],
  };
  await page.route('https://api.github.com/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/search/topics')
      return route.fulfill({
        json: { items: [{ name: 'react', short_description: null }] },
      });
    if (path.endsWith(`/contents/digests/${today}.json`))
      return route.fulfill({ body: JSON.stringify(digest) });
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
}

async function setUp(page: Page): Promise<void> {
  await page.goto('/#/setup');
  await finishSetUp(page);
}

async function finishSetUp(page: Page): Promise<void> {
  await page.getByLabel('Token').fill('test-token');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('combobox', { name: 'Search topics' }).fill('rea');
  await page.getByRole('option', { name: /react/ }).click();
  await page.getByRole('button', { name: 'Done' }).click();
}

const receptionist = (page: Page) =>
  page.getByRole('complementary', { name: 'Guild receptionist' });

test('the receptionist greets each step, and remarks on what is next on the board', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  await page.goto('/#/setup');
  const said = receptionist(page).locator('[aria-live]');
  await expect(said).toContainText('guild seal');

  await setUp(page);
  await expect(page.locator('.stack-count')).toHaveText('2 left');
  await expect(said).toContainText('2');

  // Skipping the first card brings up the wildcard, which she points out with a wink.
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(said).toContainText('wildcard');
  await expect(
    page.getByRole('button', { name: 'Talk to the receptionist' }),
  ).toHaveAttribute('data-mood', 'wink');

  // Tapping her gets a reaction.
  const before = await said.textContent();
  await page.getByRole('button', { name: 'Talk to the receptionist' }).click();
  await expect(said).not.toHaveText(before ?? '');
});

test('her speech bubble fades after a reading pause and comes back on a tap', async ({
  page,
}) => {
  await page.clock.install();
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  await setUp(page);
  const bubble = page.locator('.mira-bubble');
  await expect(bubble).toBeVisible();
  await page.clock.runFor(20_000);
  await expect(bubble).toBeHidden();

  await page.getByRole('button', { name: 'Talk to the receptionist' }).click();
  await expect(bubble).toBeVisible();
});

test('the receptionist can be tucked away, and stays tucked after a reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  await setUp(page);

  await page
    .getByRole('button', { name: 'Tuck the receptionist away' })
    .click();
  await expect(receptionist(page)).toHaveClass(/minimized/);
  await expect(page.locator('.mira-bubble')).toHaveCount(0);

  await page.reload();
  await expect(receptionist(page)).toHaveClass(/minimized/);
  await page
    .getByRole('button', { name: 'Call the receptionist back' })
    .click();
  await expect(receptionist(page)).not.toHaveClass(/minimized/);
  await expect(page.locator('.mira-bubble')).toBeVisible();
});

for (const [name, width, height] of [
  ['mobile', 390, 844],
  ['narrow', 320, 568],
] as const) {
  test(`content scrolls clear of the receptionist on ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await mockDataRepo(page);
    await setUp(page);
    await expect(page.locator('.stack-count')).toHaveText('2 left');

    // Scrolled to the end, the card actions sit above her, not under her.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const mira = await page.locator('.mira-portrait').boundingBox();
    const save = await page
      .getByRole('button', { name: 'Save', exact: true })
      .boundingBox();
    if (!mira || !save) throw new Error('not laid out');
    expect(save.y + save.height).toBeLessThanOrEqual(mira.y);

    // A long line stands taller than she does, and the page still scrolls clear of it: after a
    // skip, her five-line remark on the wildcard doesn't cover the Undo button. (Retried: the room
    // for her catches up a frame after the bubble resizes.)
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(receptionist(page).locator('[aria-live]')).toContainText(
      'wildcard',
    );
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const bubble = await page.locator('.mira-bubble').boundingBox();
      const undo = await page
        .getByRole('button', { name: 'Undo skip' })
        .boundingBox();
      if (!bubble || !undo) throw new Error('not laid out');
      expect(undo.y + undo.height).toBeLessThanOrEqual(bubble.y);
    }).toPass({ timeout: 3000 });

    // She stays inside the viewport and never causes sideways scrolling.
    expect(mira.x).toBeGreaterThanOrEqual(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
}

test('without the Live2D files, the drawn receptionist stands in', async ({
  page,
}) => {
  // On the context, so it also covers requests the service worker makes.
  await page
    .context()
    .route('**/live2d/**', (route) => route.fulfill({ status: 404 }));
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  await setUp(page);
  await expect(page.locator('.mira-name')).toContainText('Mira');
  await expect(
    page.getByRole('img', { name: 'Mira, the guild receptionist' }),
  ).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);

  // No Live2D model, so no Live2D credit, but word of why she isn't in.
  await page.getByRole('link', { name: 'Tags' }).click();
  await expect(page.getByRole('status')).toContainText(
    "Mao couldn't come in. Her files aren't in the data repo",
  );
  await expect(page.getByText('Live2D Inc.')).toHaveCount(0);
});

test('with the Live2D files present, Mao is on duty, animated and credited', async ({
  page,
}) => {
  test.skip(!hasLive2D, 'Live2D sample model not downloaded (local-only)');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('404'))
      errors.push(m.text());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  await setUp(page);

  await expect(page.locator('.mira-name')).toContainText('Mao');
  const stage = page.getByRole('img', { name: 'Mao, the guild receptionist' });
  await expect(stage.locator('canvas')).toBeVisible();
  // She's alive: two frames a moment apart differ (breathing, blinking, hair physics).
  const first = await stage.screenshot();
  await expect
    .poll(async () => (await stage.screenshot()).equals(first))
    .toBe(false);

  await page.getByRole('link', { name: 'Tags' }).click();
  await expect(page.locator('.credit')).toContainText(
    'sample data owned and copyrighted by Live2D Inc.',
  );
  // Loading the runtime and model needs no CSP exceptions beyond the ones in vite.config.ts.
  expect(errors).toEqual([]);
});

test('Mao can leave while an expression still loads, without an error', async ({
  page,
}) => {
  test.skip(!hasLive2D, 'Live2D sample model not downloaded (local-only)');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Hold the expressions back until setup's Mao is gone.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let asked = false;
  await page.context().route('**/live2d/mao/expressions/*', async (route) => {
    asked = true;
    await held;
    await route.continue();
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  await page.goto('/#/setup');
  await expect.poll(() => asked).toBe(true);
  await finishSetUp(page);
  await expect(page.getByRole('link', { name: 'Tags' })).toBeVisible();
  const loaded = page.waitForResponse('**/live2d/mao/expressions/*');
  release();
  await loaded;
  await expect(page.locator('.mira-name')).toContainText('Mao');
  await page.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
});

test('on the deployed site, Mao is fetched once from the private data repo and then kept', async ({
  page,
}) => {
  test.skip(!hasLive2D, 'Live2D sample model not downloaded (local-only)');
  // Like GitHub Pages: the public site doesn't have the licensed files.
  await page
    .context()
    .route('http://localhost:4173/live2d/**', (route) =>
      route.fulfill({ status: 404, body: 'Not found' }),
    );
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  // The data repo does, under live2d/ (served here from the local copy).
  const fetched: string[] = [];
  await page.route(
    (url) =>
      url.hostname === 'api.github.com' &&
      url.pathname.includes('/contents/live2d/'),
    (route) => {
      const path = decodeURIComponent(new URL(route.request().url()).pathname);
      const file = path.slice(
        path.indexOf('/contents/live2d/') + '/contents/live2d/'.length,
      );
      fetched.push(file);
      expect(route.request().headers()['authorization']).toBe(
        'Bearer test-token',
      );
      return route.fulfill({
        body: readFileSync(
          new URL(`../public/live2d/${file}`, import.meta.url),
        ),
      });
    },
  );
  await setUp(page);

  await expect(page.locator('.mira-name')).toContainText('Mao');
  await expect(
    page
      .getByRole('img', { name: 'Mao, the guild receptionist' })
      .locator('canvas'),
  ).toBeVisible();
  expect(fetched).toContain('live2dcubismcore.min.js');
  expect(fetched).toContain('mao/mao_pro.moc3');

  // Kept on the device: a fresh visit shows her straight away, without fetching anything again.
  fetched.length = 0;
  await page.reload();
  await expect(page.locator('.mira-name')).toContainText('Mao');
  await expect(
    page
      .getByRole('img', { name: 'Mao, the guild receptionist' })
      .locator('canvas'),
  ).toBeVisible();
  expect(fetched).toEqual([]);

  // Mira is never named while Mao is still coming in.
  await page.addInitScript(() => {
    const seen = ((window as unknown as { names: string[] }).names =
      []) as string[];
    new MutationObserver(() => {
      const name = document.querySelector('.mira-name')?.textContent;
      if (name) seen.push(name);
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });

  // Ctrl+Shift+R loads the page without its service worker, which is what serves her files.
  const cdp = await page.context().newCDPSession(page);
  const loaded = page.waitForEvent('load');
  await cdp.send('Page.reload', { ignoreCache: true });
  await loaded;
  await expect(page.locator('.mira-name')).toContainText('Mao');
  const names = await page.evaluate(
    () => (window as unknown as { names: string[] }).names,
  );
  expect(names.filter((n) => n.includes('Mira'))).toEqual([]);
  expect(fetched).toEqual([]);
});

test("when Mao's download fails, the Tags screen says why, and trying again brings her in", async ({
  page,
}) => {
  test.skip(!hasLive2D, 'Live2D sample model not downloaded (local-only)');
  await page
    .context()
    .route('http://localhost:4173/live2d/**', (route) =>
      route.fulfill({ status: 404, body: 'Not found' }),
    );
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDataRepo(page);
  let outage = true;
  await page.route(
    (url) =>
      url.hostname === 'api.github.com' &&
      url.pathname.includes('/contents/live2d/'),
    (route) => {
      const path = decodeURIComponent(new URL(route.request().url()).pathname);
      const file = path.slice(path.indexOf('/contents/live2d/') + 17);
      if (outage && file.endsWith('.png'))
        return route.fulfill({ status: 502, body: 'Bad gateway' });
      return route.fulfill({
        body: readFileSync(
          new URL(`../public/live2d/${file}`, import.meta.url),
        ),
      });
    },
  );
  await setUp(page);
  await page.getByRole('link', { name: 'Tags' }).click();
  await expect(page.getByRole('status')).toContainText(
    "Mao couldn't come in. The download failed: GitHub HTTP 502",
  );
  await expect(page.locator('.mira-name')).toContainText('Mira');

  outage = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.mira-name')).toContainText('Mao');
  await expect(page.locator('.credit')).toContainText('Live2D Inc.');
});
