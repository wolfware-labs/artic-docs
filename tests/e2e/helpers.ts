import { expect, type Page } from '@playwright/test';

export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

type Rgba = [number, number, number, number];

/** Reads a computed `rgb()` or `rgba()` colour. */
export function parseColor(css: string): Rgba {
  const m = /rgba?\(([^)]+)\)/.exec(css);
  if (!m) throw new Error(`not an rgb colour: ${css}`);
  const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return [r, g, b, a];
}

/** Paints `top` over the opaque `bottom`. */
export function over(top: Rgba, bottom: Rgba): Rgba {
  const a = top[3];
  return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1) as Rgba;
}

function luminance([r, g, b]: Rgba): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** The WCAG 2 contrast ratio of two opaque colours. */
export function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export type TextSample = { text: string; color: string; backgrounds: string[] };

/**
 * Every visible element under `selector` that holds text of its own, with its colour and
 * the background colours of it and its ancestors, nearest first, up to the first opaque
 * one (the page's background when none is).
 */
export async function textSamples(page: Page, selector: string): Promise<TextSample[]> {
  return page.locator(selector).evaluate((root) => {
    const out: { text: string; color: string; backgrounds: string[] }[] = [];
    for (const el of [root, ...root.querySelectorAll('*')]) {
      const own = [...el.childNodes]
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? '')
        .join('')
        .trim();
      if (!own) continue;
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (box.width === 0 || box.height === 0 || style.visibility === 'hidden') continue;
      const backgrounds: string[] = [];
      for (let e: Element | null = el; e; e = e.parentElement) {
        const bg = getComputedStyle(e).backgroundColor;
        if (bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') continue;
        backgrounds.push(bg);
        if (!bg.startsWith('rgba') || bg.endsWith(', 1)')) break;
      }
      out.push({ text: own, color: style.color, backgrounds });
    }
    return out;
  });
}

/** The colour a sample's text is drawn on, from its backgrounds, nearest first. */
export function paintedBackground(sample: TextSample, base: Rgba = [255, 255, 255, 1]): Rgba {
  return sample.backgrounds.reduceRight<Rgba>((under, bg) => over(parseColor(bg), under), base);
}
