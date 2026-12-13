import { expect, test } from '@playwright/test';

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
