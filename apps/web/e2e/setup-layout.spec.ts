import { expect, test } from '@playwright/test';

const GUTTER = 16;

for (const [name, width, height] of [
  ['mobile', 390, 844],
  ['desktop', 1280, 800],
] as const) {
  test(`setup screen is inset and tidy on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/#/setup');

    const heading = page.getByRole('heading', { name: 'Set up this device' });
    await expect(heading).toBeVisible();

    const input = await page.getByLabel('Token').boundingBox();
    const button = await page
      .getByRole('button', { name: 'Continue' })
      .boundingBox();
    const intro = await page.locator('form.setup p').first().boundingBox();
    const title = await heading.boundingBox();
    if (!input || !button || !intro || !title)
      throw new Error('setup elements not laid out');

    // Content never touches the viewport edges.
    for (const box of [input, button, title]) {
      expect(box.x).toBeGreaterThanOrEqual(GUTTER);
      expect(width - (box.x + box.width)).toBeGreaterThanOrEqual(GUTTER);
    }
    // Centered column, capped at 34rem (544px).
    expect(input.width).toBeLessThanOrEqual(544);
    expect(
      Math.abs(input.x - (width - (input.x + input.width))),
    ).toBeLessThanOrEqual(1);
    // Heading sits close to its intro text, not a full default margin above it.
    expect(intro.y - (title.y + title.height)).toBeLessThanOrEqual(24);
  });
}
