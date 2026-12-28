import { expect, test as base, type Page } from '@playwright/test';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

/** A copy of the build on its own origin, where a test can publish a newer version. */
const test = base.extend<{ site: { url: string; publish: () => void } }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright reads the fixture's needs from this pattern
  site: async ({}, provide) => {
    const dir = mkdtempSync(join(tmpdir(), 'repo-digest-site-'));
    cpSync(DIST, dir, {
      recursive: true,
      filter: (path) => !path.includes('live2d'),
    });
    const server = createServer((req, res) => {
      const path = new URL(req.url ?? '/', 'http://localhost').pathname;
      const file = normalize(path === '/' ? '/index.html' : path);
      try {
        const body = readFileSync(join(dir, file));
        res.setHeader(
          'content-type',
          TYPES[extname(file)] ?? 'application/octet-stream',
        );
        res.setHeader('cache-control', 'max-age=600'); // as GitHub Pages does
        res.end(body);
      } catch {
        res.writeHead(404).end();
      }
    });
    await new Promise<void>((done) => server.listen(0, 'localhost', done));
    const { port } = server.address() as AddressInfo;
    await provide({
      url: `http://localhost:${port}/`,
      publish: () => {
        const edit = (name: string, from: RegExp, to: string) => {
          const text = readFileSync(join(dir, name), 'utf8');
          const next = text.replace(from, to);
          if (next === text) throw new Error(`${name}: nothing to change`);
          writeFileSync(join(dir, name), next);
        };
        edit('index.html', /<html /, '<html data-release="2" ');
        edit(
          'sw.js',
          /(url:\s*"index\.html",\s*revision:\s*")[^"]+/,
          '$1release-2',
        );
      },
    });
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  },
});

const controlled = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);

/** Ctrl+Shift+R: the browser loads the page without its service worker. */
async function hardReload(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const loaded = page.waitForEvent('load');
  await cdp.send('Page.reload', { ignoreCache: true });
  await loaded;
}

test('a newer version shows up after one refresh', async ({ page, site }) => {
  await page.goto(site.url);
  await controlled(page);
  site.publish();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-release', '2');
  await expect(page.getByLabel('Token')).toBeVisible();
});

test('an update never takes away what the user is typing', async ({
  page,
  site,
}) => {
  await page.goto(site.url);
  await controlled(page);
  await page.getByLabel('Token').fill('half-typed');
  site.publish();
  await page.evaluate(async () =>
    (await navigator.serviceWorker.getRegistration())?.update(),
  );
  const update = page.getByRole('button', { name: 'Update now' });
  await expect(update).toBeVisible();
  await expect(page.getByLabel('Token')).toHaveValue('half-typed');
  await update.click();
  await expect(page.locator('html')).toHaveAttribute('data-release', '2');
  await expect(update).toHaveCount(0);
});

test('a hard refresh keeps the files that are saved on the device', async ({
  page,
  site,
}) => {
  await page.goto(site.url);
  await controlled(page);
  // Mao's files are served from this cache. A stand-in, since hers are licensed and not in CI.
  await page.evaluate(async () => {
    const cache = await caches.open('live2d');
    await cache.put('/live2d/probe.json', new Response('{"kept":true}'));
  });
  await hardReload(page);
  await controlled(page);
  const probe = await page.evaluate(async () =>
    (await fetch('/live2d/probe.json')).text(),
  );
  expect(probe).toBe('{"kept":true}');
});
