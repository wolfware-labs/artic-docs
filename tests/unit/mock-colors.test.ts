import { describe, expect, it } from 'vitest';
import { readFileSync, globSync } from 'node:fs';

// The mock sign-in app (the hero demo, the getting-started window, the same-pixels stack and the
// accessibility panel) is drawn in four colors. tokens.css names each once; a component reads the
// token, so the next change of the mock's look is one edit.
const mock = {
  '--mock-bg': '#f3f7fa',
  '--mock-ink': '#18293a',
  '--mock-edge': '#c9d6e1',
  '--mock-hint': '#6f8295',
};

// A file where one of those hex values means something else, with the reason.
const elsewhere: Record<string, string> = {
  'src/styles/starlight.css': 'Starlight light-theme values (--sl-color-gray-7, --sl-color-bg-sidebar)',
};

const files = globSync('src/**/*.{astro,css,ts,tsx,mjs,md,mdx}').filter(
  (f) => !f.startsWith('src/content/docs/docs/contributing/'),
);

describe('mock app colors', () => {
  it('finds source files to check', () => {
    expect(files).toContain('src/styles/tokens.css');
  });

  it('names each color once in tokens.css', () => {
    const tokens = readFileSync('src/styles/tokens.css', 'utf8');
    for (const [name, hex] of Object.entries(mock)) {
      expect(tokens, name).toMatch(new RegExp(`${name}:\\s*${hex};`, 'i'));
      expect(tokens.toLowerCase().split(hex).length - 1, hex).toBe(1);
    }
  });

  const checked = files.filter((f) => f !== 'src/styles/tokens.css' && !(f in elsewhere));

  it.each(checked)('%s writes none of them as hex', (file) => {
    const text = readFileSync(file, 'utf8').toLowerCase();
    expect(Object.values(mock).filter((hex) => text.includes(hex))).toEqual([]);
  });

  it.each(Object.keys(elsewhere))('%s is listed with a reason and still writes one of them', (file) => {
    expect(files).toContain(file);
    expect(elsewhere[file]).not.toBe('');
    const text = readFileSync(file, 'utf8').toLowerCase();
    expect(Object.values(mock).some((hex) => text.includes(hex))).toBe(true);
  });
});
