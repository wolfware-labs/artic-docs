import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tempDirs } from '../temp-dirs';

const repo = resolve(__dirname, '../..');

describe('sync-contributor-docs', () => {
  const tempDir = tempDirs();

  // A site with the sync scripts, the repo's dependencies and contributor pages from an earlier sync.
  function site() {
    const dir = tempDir('artic-sync-site-');
    for (const f of ['scripts/sync-contributor-docs.mjs', 'scripts/lib/contributor-docs.mjs']) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), readFileSync(join(repo, f)));
    }
    symlinkSync(join(repo, 'node_modules'), join(dir, 'node_modules'));
    mkdirSync(join(dir, 'src/content/docs/docs/contributing'), { recursive: true });
    writeFileSync(join(dir, 'src/content/docs/docs/contributing/architecture.md'), 'earlier sync\n');
    return dir;
  }

  it.skipIf(process.platform === 'win32')('keeps the existing pages when the framework has no docs folder', () => {
    const dir = site();
    const framework = tempDir('artic-sync-framework-');
    const result = spawnSync('node', ['scripts/sync-contributor-docs.mjs'], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, ARTIC_REPO_DIR: framework },
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('missing or not a folder');
    expect(readFileSync(join(dir, 'src/content/docs/docs/contributing/architecture.md'), 'utf8')).toBe('earlier sync\n');
  });
});
