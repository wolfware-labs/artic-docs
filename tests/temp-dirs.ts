import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';

// Call at file or `describe` level: it registers one `afterAll` that removes
// every folder the returned function made, so no test has to remember to.
export function tempDirs(): (prefix: string) => string {
  const dirs: string[] = [];
  // The archive test's folder holds a copy of node_modules, which can take longer
  // to remove than the 10 seconds a hook gets by default.
  afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })), 120_000);
  return (prefix) => {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    dirs.push(dir);
    return dir;
  };
}
