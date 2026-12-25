import { describe, expect, test } from 'vitest';
import { archiveEntryProblems, parseRawDiff, regularFiles } from '../../scripts/lib/archive-patch.mjs';

const Z = '0'.repeat(40);
const H = 'a'.repeat(40);

describe('parseRawDiff', () => {
  test('reads modes, status and path from NUL-separated raw output', () => {
    const raw = `:000000 100644 ${Z} ${H} A\0src/content/docs/0.1/a b.md\0:100644 000000 ${H} ${Z} D\0x\n.md\0`;
    expect(parseRawDiff(raw)).toEqual([
      { oldMode: '000000', newMode: '100644', sha: H, status: 'A', path: 'src/content/docs/0.1/a b.md' },
      { oldMode: '100644', newMode: '000000', sha: Z, status: 'D', path: 'x\n.md' },
    ]);
  });

  test('reads nothing from empty output', () => {
    expect(parseRawDiff('')).toEqual([]);
  });
});

describe('regularFiles', () => {
  test('maps each regular file to its blob and leaves out everything else', () => {
    const raw = [
      `100644 blob ${H}\ta b\t.png`,
      `120000 blob ${H}\tlink.png`,
      `100755 blob ${H}\trun.png`,
      `040000 tree ${H}\t0.1`,
      '',
    ].join('\0');
    expect(regularFiles(raw)).toEqual(new Map([['a b\t.png', H]]));
  });

  test('reads nothing from empty output', () => {
    expect(regularFiles('')).toEqual(new Map());
  });
});

describe('archiveEntryProblems', () => {
  const add = (path: string, newMode = '100644') => ({ oldMode: '000000', newMode, status: 'A', path });
  // The version file every valid patch carries, so a test names only the entries it is about.
  const version = add('src/content/versions/0.1.json');

  test('accepts new regular files in the snapshot folders of the slug', () => {
    expect(
      archiveEntryProblems(
        [add('src/content/docs/0.1/docs/start-here/install.mdx'), add('src/content/versions/0.1.json')],
        '0.1',
      ),
    ).toEqual([]);
  });

  test.each([
    ['a workflow', '.github/workflows/x.yml'],
    ['package.json', 'package.json'],
    ['versions.json', 'versions.json'],
    ['another version', 'src/content/docs/0.2/docs/a.md'],
    ['a version with the slug as prefix', 'src/content/docs/0.10/docs/a.md'],
    ['another version file', 'src/content/versions/0.2.json'],
    ['the current docs', 'src/content/docs/docs/a.md'],
  ])('rejects %s', (_name, path) => {
    expect(archiveEntryProblems([add('src/content/docs/0.1/a.md'), version, add(path)], '0.1')).toEqual([
      `outside the 0.1 snapshot: ${path}`,
    ]);
  });

  test('rejects a symlink and a submodule', () => {
    expect(
      archiveEntryProblems(
        [add('src/content/docs/0.1/a.md', '120000'), add('src/content/docs/0.1/b', '160000'), version],
        '0.1',
      ),
    ).toEqual(['not a regular file (120000): src/content/docs/0.1/a.md', 'not a regular file (160000): src/content/docs/0.1/b']);
  });

  test('rejects an executable file', () => {
    expect(archiveEntryProblems([add('src/content/docs/0.1/a.md', '100755'), version], '0.1')).toEqual([
      'not a regular file (100755): src/content/docs/0.1/a.md',
    ]);
  });

  test('rejects changes to files that exist', () => {
    const entries = [
      add('src/content/docs/0.1/a.md'),
      version,
      { oldMode: '100644', newMode: '100644', status: 'M', path: 'src/content/docs/0.1/b.md' },
      { oldMode: '100644', newMode: '000000', status: 'D', path: 'README.md' },
      { oldMode: '100644', newMode: '100755', status: 'M', path: 'src/content/docs/0.1/c.md' },
    ];
    expect(archiveEntryProblems(entries, '0.1')).toEqual([
      'not a new file (M): src/content/docs/0.1/b.md',
      'not a new file (D): README.md',
      'not a new file (M): src/content/docs/0.1/c.md',
    ]);
  });

  test('rejects a patch with no docs pages', () => {
    expect(archiveEntryProblems([version], '0.1')).toEqual(['no pages under src/content/docs/0.1/']);
  });

  test('rejects a patch with no version file for the slug', () => {
    expect(archiveEntryProblems([add('src/content/docs/0.1/a.md')], '0.1')).toEqual([
      'no version file src/content/versions/0.1.json',
    ]);
  });

  test('rejects a version file that is not a new regular file', () => {
    const entries = [
      add('src/content/docs/0.1/a.md'),
      { oldMode: '100644', newMode: '100644', status: 'M', path: 'src/content/versions/0.1.json' },
    ];
    expect(archiveEntryProblems(entries, '0.1')).toEqual(['not a new file (M): src/content/versions/0.1.json']);
  });

  describe('images', () => {
    const other = 'b'.repeat(40);
    const current = new Map([['src/assets/examples/hello.png', H]]);
    const image = (path: string, { sha = H, newMode = '100644' } = {}) => ({ ...add(path, newMode), sha });
    const problems = (entry: ReturnType<typeof image>, images?: Map<string, string>) =>
      archiveEntryProblems([add('src/content/docs/0.1/a.md'), version, entry], '0.1', images);

    test('accepts a copy of a current image', () => {
      expect(problems(image('src/assets/examples/0.1/hello.png'), current)).toEqual([]);
    });

    test.each([
      ['other content under a current name', image('src/assets/examples/0.1/hello.png', { sha: other })],
      ['a name no current image has', image('src/assets/examples/0.1/evil.png')],
      ['a script', image('src/assets/examples/0.1/evil.js')],
      ['a nested folder', image('src/assets/examples/0.1/sub/hello.png')],
      ['a name that differs in case', image('src/assets/examples/0.1/Hello.png')],
      ['a name with a line end', image('src/assets/examples/0.1/hello.png\n')],
    ])('rejects %s', (_name, entry) => {
      expect(problems(entry, current)).toEqual([`not a copy of a current image: ${entry.path}`]);
    });

    test('rejects every image when no current image is known', () => {
      expect(problems(image('src/assets/examples/0.1/hello.png'))).toEqual([
        'not a copy of a current image: src/assets/examples/0.1/hello.png',
      ]);
    });

    test('rejects an unknown image whose entry has no blob', () => {
      const entry = add('src/assets/examples/0.1/evil.png');
      expect(archiveEntryProblems([add('src/content/docs/0.1/a.md'), version, entry], '0.1', current)).toEqual([
        'not a copy of a current image: src/assets/examples/0.1/evil.png',
      ]);
    });

    test.each([
      ['another version', 'src/assets/examples/0.2/hello.png'],
      ['a version with the slug as prefix', 'src/assets/examples/0.10/hello.png'],
      ['the current images', 'src/assets/examples/new.png'],
      ['another assets folder', 'src/assets/0.1/hello.png'],
      ['the public folder', 'public/0.1/hello.png'],
    ])('rejects an image in %s', (_name, path) => {
      expect(problems(image(path), current)).toEqual([`outside the 0.1 snapshot: ${path}`]);
    });

    test.each(['120000', '160000', '100755'])('rejects an image with mode %s', (newMode) => {
      const path = 'src/assets/examples/0.1/hello.png';
      expect(problems(image(path, { newMode }), current)).toEqual([`not a regular file (${newMode}): ${path}`]);
    });
  });
});
