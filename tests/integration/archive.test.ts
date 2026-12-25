import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { tempDirs } from '../temp-dirs';

const repo = resolve(__dirname, '../..');

describe('archive-version', () => {
  const tempDir = tempDirs();
  const work = tempDir('artic-archive-');
  const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' });

  it(
    'snapshots the docs, builds the archived pages and hands all of it to the pull request',
    () => {
      // Copy only files git knows about (or would track), so build output and local
      // folders that are ignored or excluded stay out of the temp copy.
      const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
        cwd: repo,
        encoding: 'utf8',
      })
        .split('\0')
        .filter((f) => f && existsSync(join(repo, f)));
      for (const file of files) {
        cpSync(join(repo, file), join(work, file), { recursive: true });
      }
      // A symlinked node_modules makes Vite treat every dependency as outside the project
      // root, which breaks Astro's style handling, so the install is copied instead. The
      // other dot folders are caches that tools write to while the tests run, and a file
      // that goes away in the middle of the copy fails it, so they stay behind.
      const installed = readdirSync(join(repo, 'node_modules')).filter(
        (entry) => !entry.startsWith('.') || ['.bin', '.pnpm', '.modules.yaml'].includes(entry),
      );
      mkdirSync(join(work, 'node_modules'));
      execFileSync('cp', ['-a', ...installed.map((entry) => join(repo, 'node_modules', entry)), join(work, 'node_modules')]);
      expect(existsSync(join(work, 'node_modules/.vitest-cache'))).toBe(false);

      // Start from a site with nothing archived, whatever the repo has archived by now.
      writeFileSync(join(work, 'versions.json'), '[]\n');
      for (const folder of ['src/content/docs', 'src/assets/examples']) {
        for (const entry of readdirSync(join(work, folder))) {
          if (/^\d+\.\d+$/.test(entry)) rmSync(join(work, folder, entry), { recursive: true, force: true });
        }
      }
      const versionData = join(work, 'src/content/versions');
      if (existsSync(versionData)) {
        for (const entry of readdirSync(versionData)) {
          if (entry !== '.gitkeep') rmSync(join(versionData, entry), { recursive: true, force: true });
        }
      }

      git(work, 'init', '-q');
      git(work, 'add', '-A');
      const base = git(work, 'write-tree').trim();
      // What the pull-request job checks out: the same files, before the archive.
      const checkout = tempDir('artic-archive-pr-');
      git(work, 'checkout-index', '-a', `--prefix=${checkout}/`);
      git(checkout, 'init', '-q');
      git(checkout, 'add', '-A');

      execFileSync('node', ['scripts/archive-version.mjs', '0.1.0'], {
        cwd: work,
        stdio: 'inherit',
        env: process.env,
      });

      expect(existsSync(join(work, 'src/content/docs/0.1/docs/start-here/install.mdx'))).toBe(true);
      // Contributor docs are excluded from the snapshot. The plugin still recreates their
      // (empty) directories, so assert there are no files rather than no directory.
      const snapshotContributing = join(work, 'src/content/docs/0.1/docs/contributing');
      expect(
        existsSync(snapshotContributing)
          ? readdirSync(snapshotContributing, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
          : [],
      ).toEqual([]);

      const page = join(work, 'dist/0.1/docs/start-here/install/index.html');
      expect(existsSync(page)).toBe(true);
      const html = readFileSync(page, 'utf8');
      // The plugin's version picker and its "old version" notice both render.
      expect(html).toContain('<starlight-version-select');
      expect(html).toContain('This content is for the 0.1 version.');
      // Search still renders, and the page names its version for DocSearch.
      expect(html).toContain('data-open-modal');
      expect(html).toContain('<meta name="docsearch:version" content="0.1">');
      // Our own banner override is still there.
      expect(html).toContain('prerelease-banner');

      // The workflow's own step writes the patch. This copy has no commit, so the
      // diff names the tree it started from.
      const workflow = parse(readFileSync(join(repo, '.github/workflows/archive-docs.yml'), 'utf8')) as {
        jobs: { snapshot: { steps: { name?: string; run?: string }[] } };
      };
      const step = workflow.jobs.snapshot.steps.find((s) => s.name === 'Write the snapshot patch')?.run ?? '';
      const diff = 'git diff --cached --binary ';
      expect(step).toContain(diff);
      const out = tempDir('artic-archive-patch-');
      execFileSync('bash', ['-ec', step.replace(diff, `${diff}${base} `)], {
        cwd: work,
        env: { ...process.env, RUNNER_TEMP: out },
      });
      execFileSync('node', ['scripts/apply-archive.mjs', join(out, 'archive.patch'), '0.1.0'], {
        cwd: checkout,
        stdio: 'inherit',
        env: { ...process.env, GITHUB_OUTPUT: '' },
      });

      // The pull request holds exactly the files that were just built, so it
      // builds too: a file the patch leaves out shows up here by name.
      git(work, 'add', '-A');
      const built = git(work, 'ls-files', '-s');
      expect(built).toMatch(/\tsrc\/assets\/examples\/0\.1\/.+\.png$/m);
      expect(git(checkout, 'ls-files', '-s')).toBe(built);
    },
    480_000,
  );
});

describe('archive-version early exits', () => {
  const tempDir = tempDirs();

  // A small copy of the layout the script needs, with the build replaced by a
  // command that leaves a marker file so a test can tell whether it ran.
  function setup(versions: string) {
    const dir = tempDir('artic-archive-fast-');
    mkdirSync(join(dir, 'scripts'));
    mkdirSync(join(dir, 'src/lib'), { recursive: true });
    cpSync(join(repo, 'scripts/archive-version.mjs'), join(dir, 'scripts/archive-version.mjs'));
    cpSync(join(repo, 'src/lib/versions.mjs'), join(dir, 'src/lib/versions.mjs'));
    writeFileSync(join(dir, 'versions.json'), versions);
    const marker = join(dir, 'built');
    writeFileSync(join(dir, 'build.sh'), `#!/bin/sh\ntouch "${marker}"\n`, { mode: 0o755 });
    return { dir, marker };
  }

  function run(dir: string, version: string, extra: Record<string, string> = {}) {
    return spawnSync('node', ['scripts/archive-version.mjs', version], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, ARCHIVE_BUILD_CMD: join(dir, 'build.sh'), ...extra },
    });
  }

  it.each(['1.2.0-beta.1', '0.1.0; touch x', ''])('rejects %j before building', (version) => {
    const { dir, marker } = setup('[]\n');
    const result = run(dir, version);
    expect(result.status).toBe(1);
    expect(existsSync(marker)).toBe(false);
    expect(existsSync(join(dir, 'x'))).toBe(false);
    expect(readFileSync(join(dir, 'versions.json'), 'utf8')).toBe('[]\n');
  });

  it('does nothing for a patch of an archived line', () => {
    const { dir, marker } = setup('["0.1"]\n');
    const out = join(dir, 'github-output');
    const result = run(dir, '0.1.1', { GITHUB_OUTPUT: out });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('0.1 is already archived');
    expect(existsSync(marker)).toBe(false);
    expect(readFileSync(join(dir, 'versions.json'), 'utf8')).toBe('["0.1"]\n');
    expect(readFileSync(out, 'utf8')).toBe('slug=0.1\nadded=false\n');
  });

  it('records a new line and builds', () => {
    const { dir, marker } = setup('["0.1"]\n');
    const out = join(dir, 'github-output');
    const result = run(dir, '0.2.0', { GITHUB_OUTPUT: out });
    expect(result.status).toBe(0);
    expect(existsSync(marker)).toBe(true);
    expect(JSON.parse(readFileSync(join(dir, 'versions.json'), 'utf8'))).toEqual(['0.1', '0.2']);
    expect(readFileSync(out, 'utf8')).toBe('slug=0.2\nadded=true\n');
  });
});
