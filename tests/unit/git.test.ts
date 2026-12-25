import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { childEnv, git } from '../git';
import { tempDirs } from '../temp-dirs';

describe('git in tests', () => {
  const tempDir = tempDirs();

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('works in the folder it is given when the environment names another repository', () => {
    const decoy = tempDir('artic-git-decoy-');
    git(decoy, 'init', '-q');
    const dir = tempDir('artic-git-');
    writeFileSync(join(dir, 'a.txt'), 'a\n');

    vi.stubEnv('GIT_DIR', join(decoy, '.git'));
    vi.stubEnv('GIT_INDEX_FILE', join(decoy, '.git/index'));
    git(dir, 'init', '-q');
    git(dir, 'add', '-A');
    vi.unstubAllEnvs();

    expect(git(decoy, 'ls-files')).toBe('');
    expect(git(dir, 'ls-files')).toBe('a.txt\n');
  });

  it('gives a child the environment without the variables of a repository', () => {
    vi.stubEnv('GIT_DIR', '/nowhere/.git');
    vi.stubEnv('GIT_INDEX_FILE', '/nowhere/.git/index');
    vi.stubEnv('GIT_WORK_TREE', '/nowhere');
    vi.stubEnv('ARTIC_TEST_KEPT', 'kept');
    const env = childEnv();
    vi.unstubAllEnvs();

    expect(env).not.toHaveProperty('GIT_DIR');
    expect(env).not.toHaveProperty('GIT_INDEX_FILE');
    expect(env).not.toHaveProperty('GIT_WORK_TREE');
    expect(env.ARTIC_TEST_KEPT).toBe('kept');
  });
});
