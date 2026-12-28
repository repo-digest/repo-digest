import { expect, test, type Page } from '@playwright/test';

/** Persistence is async (IndexedDB); wait until a tag is stored so a reload can't race it. */
async function untilPersisted(page: Page, tag: string): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(
        (name) =>
          new Promise<boolean>((resolve) => {
            const open = indexedDB.open('keyval-store');
            open.onerror = () => resolve(false);
            open.onsuccess = () => {
              const get = open.result
                .transaction('keyval')
                .objectStore('keyval')
                .get('repo-digest/state/v1');
              get.onsuccess = () => {
                const tags = get.result?.profile?.tags ?? {};
                resolve(Boolean(tags[name] && !tags[name].removed.value));
              };
              get.onerror = () => resolve(false);
            };
          }),
        tag,
      ),
    )
    .toBe(true);
}

test('pick tags from topic search, then view and remove them on the Tags screen', async ({
  page,
}) => {
  await page.route('https://api.github.com/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/search/topics') {
      const q = url.searchParams.get('q');
      const items =
        q === 'rea'
          ? [
              { name: 'react', short_description: 'A UI library' },
              { name: 'reactive', short_description: null },
            ]
          : [];
      return route.fulfill({ json: { items } });
    }
    if (url.pathname === '/search/repositories') {
      const known = url.searchParams.get('q') === 'topic:react';
      return route.fulfill({ json: { total_count: known ? 1 : 0 } });
    }
    if (url.pathname.startsWith('/repos/')) return route.fulfill({ json: {} }); // token check
    return route.abort(); // sync stays offline
  });

  await page.goto('/#/setup');
  await page.getByLabel('Token').fill('test-token');
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByRole('combobox', { name: 'Search topics' }).fill('rea');
  await expect(page.getByRole('option')).toHaveCount(2);
  await page.getByRole('option', { name: /react A UI library/ }).click();
  await expect(
    page.getByRole('list', { name: 'Your tags' }).getByText('react'),
  ).toBeVisible();

  // A tag no repo uses is flagged; a real one is not.
  await page.getByRole('combobox', { name: 'Search topics' }).fill('rea');
  await page.getByRole('option', { name: /reactive/ }).click();
  const tags = page.getByRole('list', { name: 'Your tags' });
  // Picked topics are remembered as real; forget that to simulate a tag added elsewhere.
  await expect(tags.locator('.chip.unknown')).toHaveCount(0);
  await untilPersisted(page, 'reactive');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(tags.locator('.chip.unknown')).toHaveText(/reactive/);
  await expect(
    tags.locator('.chip', { hasText: 'react' }).first(),
  ).not.toHaveClass(/unknown/);
  await page.getByRole('button', { name: 'Remove reactive' }).click();

  // A query with no real topics offers nothing to add.
  await page.getByRole('combobox', { name: 'Search topics' }).fill('zzzz');
  await expect(page.getByText('No matching topics.')).toBeVisible();

  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('link', { name: 'Tags' }).click();
  await expect(page.getByRole('heading', { name: 'Your tags' })).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Your tags' }).getByText('react'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Remove react' }).click();
  await expect(
    page.getByRole('list', { name: 'Your tags' }).getByText('react'),
  ).toHaveCount(0);
});

test('a wildcard pattern can be added, and a bare * cannot', async ({
  page,
}) => {
  await page.route('https://api.github.com/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/search/topics') {
      const items =
        url.searchParams.get('q') === 'nest'
          ? [{ name: 'nestjs', short_description: null }]
          : [];
      return route.fulfill({ json: { items } });
    }
    if (url.pathname.startsWith('/repos/')) return route.fulfill({ json: {} });
    return route.abort();
  });
  await page.goto('/#/setup');
  await page.getByLabel('Token').fill('test-token');
  await page.getByRole('button', { name: 'Continue' }).click();

  const search = page.getByRole('combobox', { name: 'Search topics' });
  await search.fill('*');
  await expect(page.getByText('Add pattern')).toHaveCount(0);

  await search.fill('nest*');
  await page.getByRole('option', { name: /Add pattern nest\*/ }).click();
  const tags = page.getByRole('list', { name: 'Your tags' });
  await expect(tags.getByText('nest*')).toBeVisible();
  // nestjs matches the pattern, so it is not flagged as unverified.
  await expect(tags.locator('.chip.unknown')).toHaveCount(0);
});

test('topic search still works when GitHub refuses the token for search', async ({
  page,
}) => {
  await page.route('https://api.github.com/**', (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname === '/search/topics') {
      if (req.headers()['authorization']) {
        return route.fulfill({
          status: 403,
          json: { message: 'Resource not accessible by personal access token' },
        });
      }
      return route.fulfill({
        json: { items: [{ name: 'react', short_description: null }] },
      });
    }
    if (url.pathname.startsWith('/repos/')) return route.fulfill({ json: {} });
    return route.abort();
  });
  await page.goto('/#/setup');
  await page.getByLabel('Token').fill('fine-grained-token');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('combobox', { name: 'Search topics' }).fill('rea');
  await expect(page.getByRole('option', { name: /react/ })).toBeVisible();
});

test('a rate limit is explained, and tag checks are cached across visits', async ({
  page,
}) => {
  let topicChecks = 0;
  let limited = true;
  await page.route('https://api.github.com/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/search/topics') {
      if (limited) {
        return route.fulfill({
          status: 403,
          headers: {
            'x-ratelimit-remaining': '0',
            'access-control-expose-headers': 'x-ratelimit-remaining',
          },
          json: { message: 'API rate limit exceeded' },
        });
      }
      return route.fulfill({
        json: { items: [{ name: 'react', short_description: null }] },
      });
    }
    if (url.pathname === '/search/repositories') {
      topicChecks++;
      return route.fulfill({ json: { total_count: 5 } });
    }
    if (url.pathname.startsWith('/repos/')) return route.fulfill({ json: {} });
    return route.abort();
  });
  await page.goto('/#/setup');
  await page.getByLabel('Token').fill('test-token');
  await page.getByRole('button', { name: 'Continue' }).click();

  const search = page.getByRole('combobox', { name: 'Search topics' });
  await search.fill('rea');
  await expect(
    page.getByText('GitHub search rate limit reached'),
  ).toBeVisible();

  limited = false;
  await search.fill('reac');
  await page.getByRole('option', { name: /react/ }).click();
  await expect(
    page.getByRole('list', { name: 'Your tags' }).getByText('react'),
  ).toBeVisible();

  // Picking a real topic is remembered: neither it nor a reload triggers a verification search.
  await untilPersisted(page, 'react');
  await page.reload();
  await expect(
    page.getByRole('list', { name: 'Your tags' }).getByText('react'),
  ).toBeVisible();
  await page.waitForTimeout(800);
  expect(topicChecks).toBe(0);
});

test('the topic list closes on an outside click or Escape and reopens on typing', async ({
  page,
}) => {
  await page.route('https://api.github.com/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/search/topics') {
      return route.fulfill({
        json: { items: [{ name: 'react', short_description: null }] },
      });
    }
    if (url.pathname.startsWith('/repos/')) return route.fulfill({ json: {} });
    return route.abort();
  });
  await page.goto('/#/setup');
  await page.getByLabel('Token').fill('test-token');
  await page.getByRole('button', { name: 'Continue' }).click();

  const search = page.getByRole('combobox', { name: 'Search topics' });
  const list = page.getByRole('listbox', { name: 'Matching topics' });
  await search.fill('rea');
  await expect(list).toBeVisible();

  await page.getByRole('heading', { name: 'Your interests' }).click();
  await expect(list).toBeHidden();
  await expect(search).toHaveValue('rea');

  await search.focus();
  await expect(list).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();

  await search.pressSequentially('c');
  await expect(list).toBeVisible();
});
