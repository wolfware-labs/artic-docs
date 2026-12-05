import { test, expect } from '@playwright/test';
import {
  DEVICE_LABEL,
  DEVICES,
  START_DEVICE,
  msUntilDevice,
  type Device,
} from '../../src/components/landing/hero-script';
import { expectNoHorizontalScroll } from './helpers';

const device = '.hero .hd';
const button = '.hero .hd-btn';
const code = '.hero .hd-code';

// Time for the loop to reach a device (from the page load, or from another device), plus
// room for a slow machine.
const until = (frame: Device, from?: Device) => ({ timeout: msUntilDevice(frame, from) + 4000 });

test.describe('hero demo', () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  test('edits the XAML and the window follows, then moves to a phone', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator(device)).toHaveAttribute('data-device', 'desktop');
    await expect(page.locator(button)).toHaveText('Sign in');

    await expect(page.locator(code)).toContainText('Content="Log in"', { timeout: 6000 });
    await expect(page.locator(button)).toHaveText('Log in');
    await expect(page.locator(device)).toHaveAttribute('data-device', 'phone', until('phone'));
  });

  test('the device switch highlights the current frame', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.hero .hd-switch .on')).toHaveText('Desktop');
    await expect(page.locator(device)).toHaveAttribute('data-device', 'phone', until('phone'));
    await expect(page.locator('.hero .hd-switch .on')).toHaveText('Phone');
  });

  test('the loop visits web and comes back to desktop', async ({ page }) => {
    test.setTimeout(msUntilDevice('web') + 40000);
    await page.goto('/');
    await expect(page.locator(device)).toHaveAttribute('data-device', 'web', until('web'));
    await expect(page.locator('.hero .hd-switch .on')).toHaveText('Web');
    await expect(page.locator(device)).toHaveAttribute('data-device', 'desktop', until('desktop', 'web'));
    await expect(page.locator('.hero .hd-switch .on')).toHaveText('Desktop');
  });

  test('shows a browser bar with an address on web', async ({ page }) => {
    test.setTimeout(msUntilDevice('web') + 20000);
    await page.goto('/');
    await expect(page.locator(device)).toHaveAttribute('data-device', 'web', until('web'));
    await expect(page.locator('.hero .hd-screen .hd-browser .hd-address')).toHaveText('localhost:8080');
  });

  test('no longer marks web as coming soon', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.hero .hd-soon')).toHaveCount(0);
    expect(await page.locator('body').innerText()).not.toContain('SOON');
    await expect(page.locator('.hero .hd-switch span:not(.hd-thumb)')).toHaveText([
      'Desktop',
      'Phone',
      'Tablet',
      'Web',
    ]);
  });

  test('states the goal in the title, and the meta description repeats the subtitle', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.hero h1')).toHaveText('artic: Write the app.Run it everywhere.');
    const sub = (await page.locator('.hero .sub').innerText()).replace(/\s+/g, ' ').trim();
    expect(sub).toBe(
      'artic is a cross-platform UI framework for Rust: views in XAML, logic in Rust, and one GPU renderer that draws the same pixels on every platform.',
    );
    await expect(page.locator('head meta[name="description"]')).toHaveAttribute('content', sub);
  });

  test('highlights XAML and Rust in the subtitle', async ({ page }) => {
    await page.goto('/');
    const marks = page.locator('.hero .sub strong');
    await expect(marks).toHaveText(['XAML', 'Rust']);
    const [mark, rest] = await Promise.all([
      marks.first().evaluate((e) => ({ weight: Number(getComputedStyle(e).fontWeight), color: getComputedStyle(e).color })),
      page.locator('.hero .sub').evaluate((e) => getComputedStyle(e).color),
    ]);
    expect(mark.weight).toBeGreaterThanOrEqual(600);
    expect(mark.color).not.toBe(rest);
  });

  test('the editor card shows every line in full', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const fits = await page.locator(code).evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(fits).toBe(true);
  });
});

for (const width of [1920, 1600, 1536, 1366, 1280, 1120]) {
  test.describe(`hero demo at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('the editor card never covers the hero copy, in any frame', async ({ page }) => {
      test.setTimeout(msUntilDevice('web') + 20000);
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      for (const frame of DEVICES) {
        await expect(page.locator(device)).toHaveAttribute('data-device', frame, until(frame));
        // Let the frame finish its morph before measuring.
        await page.waitForTimeout(900);
        const gap = await page.evaluate(() => {
          const sub = document.querySelector('.hero .sub')!;
          const range = document.createRange();
          range.selectNodeContents(sub);
          const textRight = Math.max(...[...range.getClientRects()].map((r) => r.right));
          return document.querySelector('.hero .hd-code')!.getBoundingClientRect().left - textRight;
        });
        expect(gap, `gap in the ${frame} frame`).toBeGreaterThanOrEqual(8);
      }
    });
  });
}

for (const viewport of [
  { width: 1600, height: 900 },
  { width: 375, height: 812 },
]) {
  test.describe(`hero demo switch at ${viewport.width}px`, () => {
    test.use({ viewport });

    // The thumb moves by --i alone, so a column width that differs between the thumb and
    // the labels shows only at the later devices.
    test('the thumb settles under the current label after each device', async ({ page }) => {
      test.setTimeout(msUntilDevice('web') + msUntilDevice(START_DEVICE, 'web') + 20000);
      await page.goto('/');
      const thumb = page.locator('.hero .hd-thumb');
      const on = page.locator('.hero .hd-switch .on');
      const visits: [Device, Device | undefined][] = [
        ...DEVICES.map((d, i): [Device, Device | undefined] => [d, DEVICES[i - 1]]),
        [START_DEVICE, DEVICES[DEVICES.length - 1]],
      ];
      for (const [frame, from] of visits) {
        const reached = until(frame, from);
        await expect(page.locator(device)).toHaveAttribute('data-device', frame, reached);
        await expect(on).toHaveText(DEVICE_LABEL[frame]);
        await expect
          .poll(
            async () => {
              const [t, o] = await Promise.all([thumb.boundingBox(), on.boundingBox()]);
              return Math.abs(t!.x - o!.x);
            },
            { message: `thumb under ${frame}`, timeout: 2000 },
          )
          .toBeLessThanOrEqual(1);
      }
    });
  });
}

test.describe('hero demo with reduced motion', () => {
  test.use({ viewport: { width: 1600, height: 900 }, reducedMotion: 'reduce' });

  test('stays on the first frame', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(5000);
    await expect(page.locator(device)).toHaveAttribute('data-device', 'desktop');
    await expect(page.locator(button)).toHaveText('Sign in');
  });
});

test.describe('hero demo on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('never scrolls the page sideways, in any frame', async ({ page }) => {
    test.setTimeout(msUntilDevice('web') + 20000);
    await page.goto('/');
    await expectNoHorizontalScroll(page);
    for (const frame of DEVICES.filter((d) => d !== START_DEVICE)) {
      await expect(page.locator(device)).toHaveAttribute('data-device', frame, until(frame));
      await expectNoHorizontalScroll(page);
    }
  });
});
