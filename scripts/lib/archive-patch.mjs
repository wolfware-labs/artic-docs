/**
 * Reads the output of `git diff-index --raw -z --no-renames`: for each entry,
 * ":<old mode> <new mode> <old sha> <new sha> <status>" and the path, each
 * ending in a NUL.
 */
export function parseRawDiff(raw) {
  const parts = raw.split('\0');
  const entries = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const [oldMode, newMode, , sha, status] = parts[i].slice(1).split(' ');
    entries.push({ oldMode, newMode, sha, status, path: parts[i + 1] });
  }
  return entries;
}

/** Where the images that docs pages import live. The archive copies them to a folder per version in it. */
export const IMAGES = 'src/assets/examples/';

/**
 * Reads the output of `git ls-tree -z`: the blob of each regular file, by path.
 * Folders, symlinks, submodules and executable files are left out.
 */
export function regularFiles(raw) {
  const files = new Map();
  for (const entry of raw.split('\0')) {
    const tab = entry.indexOf('\t');
    const [mode, , sha] = entry.slice(0, tab).split(' ');
    if (mode === '100644') files.set(entry.slice(tab + 1), sha);
  }
  return files;
}

/**
 * What keeps an archive patch from being applied, or [] when nothing does. A
 * patch may only add regular files, and only these: pages of the docs snapshot
 * of `slug`, its version file, and copies of the current images. It must add
 * the version file, since applying it records `slug` in versions.json; `slug`
 * must already have passed versionSlug. `images` maps the path of each file
 * directly in IMAGES, before the patch, to its blob, so a patch can add
 * nothing to IMAGES but copies of what is there. The docs folder still takes
 * any regular file, an image beside a page included.
 */
export function archiveEntryProblems(entries, slug, images = new Map()) {
  const docs = `src/content/docs/${slug}/`;
  const versionFile = `src/content/versions/${slug}.json`;
  const imageCopies = `${IMAGES}${slug}/`;
  const problems = [];
  for (const { status, newMode, sha, path } of entries) {
    if (status !== 'A') problems.push(`not a new file (${status}): ${path}`);
    else if (newMode !== '100644') problems.push(`not a regular file (${newMode}): ${path}`);
    else if (path.startsWith(imageCopies)) {
      if (!sha || images.get(IMAGES + path.slice(imageCopies.length)) !== sha) {
        problems.push(`not a copy of a current image: ${path}`);
      }
    } else if (!path.startsWith(docs) && path !== versionFile) {
      problems.push(`outside the ${slug} snapshot: ${path}`);
    }
  }
  if (!entries.some((e) => e.path.startsWith(docs))) problems.push(`no pages under ${docs}`);
  if (!entries.some((e) => e.path === versionFile)) problems.push(`no version file ${versionFile}`);
  return problems;
}
