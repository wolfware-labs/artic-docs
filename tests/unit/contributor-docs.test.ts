import { cp, mkdir, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { syncContributorDocs, transformDoc } from '../../scripts/lib/contributor-docs.mjs';
import { tempDirs } from '../temp-dirs';

const FIXTURE = resolve(import.meta.dirname, '../fixtures/artic-docs');

const tempDir = tempDirs();

test('takes the title from the first H1 and drops it', () => {
  const r = transformDoc('# Backend seams\n\nBody', 'design/backends.md');
  expect(r.title).toBe('Backend seams');
  expect(r.body.trim()).toBe('Body');
});

test('design pages drop the "Design:" prefix the sidebar group already says', () => {
  expect(transformDoc('# Design: backend seams', 'design/backends.md').title).toBe('Backend seams');
  expect(transformDoc('# Design: the XAML compiler', 'design/xaml-compiler.md').title).toBe(
    'The XAML compiler',
  );
  expect(transformDoc('# Design: x', 'architecture.md').title).toBe('Design: x');
});

test('falls back to the file name when there is no H1', () => {
  expect(transformDoc('No heading', 'design/loader-values.md').title).toBe('Loader values');
});

test('rewrites relative .md links to site paths and keeps anchors', () => {
  const r = transformDoc('# T\n[x](../design/text.md#3-shaping)', 'spec/technical_spec.md');
  expect(r.body).toContain('](/docs/contributing/design/text/#3-shaping)');
});

test('resolves sibling links and lowercases underscores to hyphens', () => {
  const r = transformDoc('# T\n[x](technical_spec.md)', 'spec/other.md');
  expect(r.body).toContain('](/docs/contributing/spec/technical-spec/)');
});

test('links outside the published set point to GitHub', () => {
  const r = transformDoc('# T\n[p](internal/plans/a.md)', 'architecture.md');
  expect(r.body).toContain(
    '](https://github.com/wolfware-labs/artic/blob/main/docs/internal/plans/a.md)',
  );
});

test('leaves external links, anchors and fenced code alone', () => {
  const src = '# T\n[a](https://x.dev/a.md) [b](#b)\n\n```\n[c](d.md)\n```\n';
  const r = transformDoc(src, 'architecture.md');
  expect(r.body).toContain('](https://x.dev/a.md)');
  expect(r.body).toContain('](#b)');
  expect(r.body).toContain('[c](d.md)');
});

test('links issue and pull request numbers to the framework repo', () => {
  const issue = (n: number) => `[#${n}](https://github.com/wolfware-labs/artic/issues/${n})`;
  const r = transformDoc(
    "# T\nIssue: #240. Implemented by: #33 (renderer), (#39) | #54 | #43's walk",
    'design/backends.md',
  );
  expect(r.body).toBe(
    `Issue: ${issue(240)}. Implemented by: ${issue(33)} (renderer), (${issue(39)}) | ${issue(54)} | ${issue(43)}'s walk`,
  );
});

test('leaves anchors, colors, code and existing links without issue links', () => {
  const src = [
    '# T',
    '[spec](#6-controls) [six](#6) `#12` [#7](https://x.dev/7) Background="#3B82F6" &#123; a#1',
    '```',
    "invalid Color '#12'",
    '```',
  ].join('\n');
  const r = transformDoc(src, 'design/brush.md');
  expect(r.body).not.toContain('/issues/');
});

test('links and URLs that already hold a #number keep their text', () => {
  const src = '# T\n[Issue #12](https://x.test) https://x.test/?q=#13 <https://x.test/#14> #15';
  expect(transformDoc(src, 'design/brush.md').body).toBe(
    '[Issue #12](https://x.test) https://x.test/?q=#13 <https://x.test/#14> [#15](https://github.com/wolfware-labs/artic/issues/15)',
  );
});

test('reference links, nested parentheses and escapes keep their #numbers', () => {
  const src = [
    '# T',
    '[Issue #12][ref], [Issue #13][] and [x](https://x.test/a_(b_(c))#14) and \\#15 but #16',
    '',
    '[ref]: https://x.test/#17',
    '[Issue #13]: https://x.test',
  ].join('\n');
  const body = transformDoc(src, 'design/brush.md').body;
  expect(body.match(/\/issues\/\d+/g)).toEqual(['/issues/16']);
});

test('link titles keep their #numbers', () => {
  const src = `# T\n[a](https://x.test "Issue #12") [b](https://x.test 'see #13') [c](/d (#14)) #15`;
  expect(transformDoc(src, 'design/brush.md').body).toBe(
    `[a](https://x.test "Issue #12") [b](https://x.test 'see #13') [c](/d (#14)) [#15](https://github.com/wolfware-labs/artic/issues/15)`,
  );
});

test('URLs with balanced parentheses keep their #numbers', () => {
  const src = '# T\n[w](https://x.test/a_(b)#12) https://x.test/c_(d)#13 (see #14)';
  expect(transformDoc(src, 'design/brush.md').body).toBe(
    '[w](https://x.test/a_(b)#12) https://x.test/c_(d)#13 (see [#14](https://github.com/wolfware-labs/artic/issues/14))',
  );
});

test('code spans with longer delimiters or over two lines keep their text', () => {
  const src = '# T\n`` `#12` `` and `a\n#13` &amp;#14; then #15';
  const r = transformDoc(src, 'design/brush.md');
  expect(r.body).toBe(
    '`` `#12` `` and `a\n#13` &amp;#14; then [#15](https://github.com/wolfware-labs/artic/issues/15)',
  );
});

test('sync copies only the published set', async () => {
  const tmp = tempDir('artic-sync-');
  const written: string[] = await syncContributorDocs({ sourceDir: FIXTURE, outDir: tmp });
  expect(written.some((p) => p.includes('internal'))).toBe(false);
  expect(written.some((p) => p.includes('spikes'))).toBe(false);
  expect(written.some((p) => p.includes('README'))).toBe(false);
  expect(written.map((p) => p.slice(tmp.length + 1)).sort()).toEqual([
    'architecture.md',
    'design/loader-values.md',
    'design/text.md',
    'spec/technical-spec.md',
  ]);
});

test.skipIf(process.platform === 'win32')('sync skips symlinked files and folders', async () => {
  const source = tempDir('artic-sync-src-');
  await cp(FIXTURE, source, { recursive: true });
  const outside = tempDir('artic-sync-outside-');
  const marker = 'text from outside the docs folder';
  await writeFile(join(outside, 'outside.md'), `# Outside\n\n${marker}\n`);
  await mkdir(join(outside, 'outside-dir'));
  await writeFile(join(outside, 'outside-dir/x.md'), `# X\n\n${marker}\n`);
  await symlink(join(outside, 'outside.md'), join(source, 'design/linked.md'));
  await symlink(join(outside, 'outside-dir'), join(source, 'design/linked-dir'));

  const tmp = tempDir('artic-sync-');
  const written: string[] = await syncContributorDocs({ sourceDir: source, outDir: tmp });
  expect(written.map((p) => p.slice(tmp.length + 1)).sort()).toEqual([
    'architecture.md',
    'design/loader-values.md',
    'design/text.md',
    'spec/technical-spec.md',
  ]);
  for (const file of written) expect(await readFile(file, 'utf8')).not.toContain(marker);
});

test.skipIf(process.platform === 'win32')('sync refuses a docs folder that is a symlink', async () => {
  const outside = tempDir('artic-sync-outside-');
  await cp(FIXTURE, outside, { recursive: true });
  const clone = tempDir('artic-sync-clone-');
  await symlink(outside, join(clone, 'docs'));

  const tmp = tempDir('artic-sync-');
  await expect(syncContributorDocs({ sourceDir: join(clone, 'docs'), outDir: tmp })).rejects.toThrow(/not a folder/);
  expect(await readdir(tmp)).toEqual([]);
});

test('sync refuses a docs folder that does not exist', async () => {
  const tmp = tempDir('artic-sync-');
  await expect(syncContributorDocs({ sourceDir: join(tmp, 'missing'), outDir: tmp })).rejects.toThrow(/not a folder/);
});

test('sync replaces the pages the out dir held', async () => {
  const tmp = tempDir('artic-sync-');
  await mkdir(join(tmp, 'spec'), { recursive: true });
  await writeFile(join(tmp, 'spec/removed-upstream.md'), 'stale\n');
  await syncContributorDocs({ sourceDir: FIXTURE, outDir: tmp });
  expect((await readdir(join(tmp, 'spec'))).sort()).toEqual(['technical-spec.md']);
});

test.skipIf(process.platform === 'win32').each([
  ['missing', async (_clone: string) => {}],
  ['a symlink', async (clone: string) => symlink(FIXTURE, join(clone, 'docs'))],
  ['a file', async (clone: string) => writeFile(join(clone, 'docs'), 'not a folder\n')],
])('sync keeps the out dir when the docs folder is %s', async (_name, make) => {
  const clone = tempDir('artic-sync-clone-');
  await make(clone);
  const tmp = tempDir('artic-sync-');
  await writeFile(join(tmp, 'architecture.md'), 'kept\n');
  await expect(syncContributorDocs({ sourceDir: join(clone, 'docs'), outDir: tmp })).rejects.toThrow(/not a folder/);
  expect(await readFile(join(tmp, 'architecture.md'), 'utf8')).toBe('kept\n');
});

test('written files carry quoted frontmatter titles', async () => {
  const tmp = tempDir('artic-sync-');
  await syncContributorDocs({ sourceDir: FIXTURE, outDir: tmp });
  const out = await readFile(join(tmp, 'design/text.md'), 'utf8');
  expect(out.startsWith('---\ntitle: "Text \\"shaping\\""\n---\n')).toBe(true);
});
