import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { tempDirs } from '../temp-dirs';

const script = fileURLToPath(new URL('../../scripts/smoke-image.sh', import.meta.url));

// Stands in for a container that serves the whole site. LINKS is how many style sheets each page has, SERVER the
// first Server header and SERVERS how often the header is sent. Only the port the docker stub publishes first answers.
const CURL = `#!/usr/bin/env node
const { writeFileSync } = require('node:fs');
const args = process.argv.slice(2);
const after = (flag) => args[args.indexOf(flag) + 1];
if (new URL(args.at(-1)).port !== '49152') process.exit(1);
if (!args.includes('-D')) process.exit(0);
const path = new URL(args.at(-1)).pathname;
const status = path === '/no-such-page/' ? 404 : path === '/docs' ? 301 : 200;
const type = path.endsWith('.png') ? 'image/png' : path.endsWith('.ico') ? 'image/x-icon' : 'text/html';
const cache = path.startsWith('/_astro/') ? 'public, max-age=31536000, immutable' : 'no-cache';
writeFileSync(after('-D'), [
  'HTTP/1.1 ' + status,
  ...Array.from({ length: Number(process.env.SERVERS ?? 1) }, (_, i) => 'Server: ' + ((i === 0 && process.env.SERVER) || 'nginx')),
  'Content-Type: ' + type,
  'Cache-Control: ' + cache,
  'X-Content-Type-Options: nosniff',
  'Referrer-Policy: strict-origin-when-cross-origin',
  ...(path === '/docs' ? ['Location: /docs/'] : []),
  ...(args.includes('Accept-Encoding: gzip') ? ['Content-Encoding: gzip'] : []),
  '',
].join('\\r\\n'));
const links = Array.from({ length: Number(process.env.LINKS ?? 1) }, (_, i) => '<link href="/_astro/' + i + '.css">');
const card = '<meta property="og:image" content="https://artic.rs/og/docs/concepts/signals.png?v=1">';
writeFileSync(after('-o'), '<title>Not found</title>' + card + links.join(''));
if (args.includes('-w')) process.stdout.write(String(status));
`;

const DOCKER = '#!/bin/sh\ncase "$1" in run) echo cid ;; port) echo 0.0.0.0:49152 ;; exec) echo 101 ;; esac\n';

// Enough input to fill a pipe several times over. The tests pin which value is taken, not how the pipe ends,
// since `|| true` hides a broken pipe. The published port is the exception: its line ends in `|| fail`.
const MANY = 20_000;

const tempDir = tempDirs();
let dir: string;

function stub(name: string, body: string) {
  const path = join(dir, 'bin', name);
  writeFileSync(path, body);
  chmodSync(path, 0o755);
}

beforeEach(() => {
  dir = tempDir('artic-smoke-');
  for (const sub of ['bin', 'scripts', 'dist']) mkdirSync(join(dir, sub));
  copyFileSync(script, join(dir, 'scripts', 'smoke-image.sh'));
  writeFileSync(join(dir, 'dist', '404.html'), '<title>Not found</title>');
  stub('curl', CURL);
  stub('docker', DOCKER);
});

function smoke(extra: NodeJS.ProcessEnv = {}, args = ['site:ci']) {
  const env = { PATH: `${join(dir, 'bin')}${delimiter}${process.env.PATH}`, ...extra };
  return spawnSync('bash', [join(dir, 'scripts', 'smoke-image.sh'), ...args], { env, encoding: 'utf8' });
}

// Each check starts several processes, which can outlast the default limit on a busy machine.
describe('smoke-image.sh', { timeout: 60_000 }, () => {
  it('passes a container that serves every page and card', () => {
    const result = smoke();
    expect(result.stdout).not.toContain('FAIL');
    expect(result.stderr).not.toContain('FAIL');
    expect(result.status).toBe(0);
  });

  it('takes the first of many style sheets', () => {
    const result = smoke({ LINKS: String(MANY) });
    expect(result.stdout).toContain('ok: /_astro/0.css is cached as immutable');
    expect(result.status).toBe(0);
  });

  it('takes the first of many titles', () => {
    writeFileSync(join(dir, 'dist', '404.html'), '<title>Not found</title>\n' + '<title>Another page</title>\n'.repeat(MANY));
    expect(smoke().status).toBe(0);
  });

  it('takes the first of many published ports', () => {
    writeFileSync(join(dir, 'ports'), '0.0.0.0:49152\n' + '0.0.0.0:49153\n'.repeat(MANY));
    stub('docker', DOCKER.replace('echo 0.0.0.0:49152', `cat "${join(dir, 'ports')}"`));
    expect(smoke().status).toBe(0);
  });

  it.each([1, MANY])('fails when the Server header shows a version, sent %i times', (times) => {
    const result = smoke({ SERVER: 'nginx/1.29.4', SERVERS: String(times) });
    expect(result.stdout).toContain('FAIL: / Server hides the nginx version');
    expect(result.status).toBe(1);
  });

  it('passes a container that sends no Server header', () => {
    expect(smoke({ SERVERS: '0' }).status).toBe(0);
  });

  it.each([
    ['prints nothing', ':'],
    ['fails', 'exit 1'],
  ])('says so when docker port %s', (_, command) => {
    stub('docker', DOCKER.replace('echo 0.0.0.0:49152', command));
    const result = smoke();
    expect(result.stdout).toContain('FAIL: container publishes port 8080');
    expect(result.status).toBe(1);
  });

  it('says so when the 404 page has no title', () => {
    writeFileSync(join(dir, 'dist', '404.html'), '<p>Not found</p>');
    const result = smoke();
    expect(result.stdout).toContain('FAIL: no <title> in dist/404.html');
    expect(result.status).toBe(1);
  });

  it('says so when the landing page links no style sheet', () => {
    const result = smoke({ LINKS: '0' });
    expect(result.stdout).toContain('FAIL: / references a /_astro css file');
    expect(result.status).toBe(1);
  });

  // A failure that no check handles still ends with one FAIL line.
  function expectUnhandled(result: ReturnType<typeof smoke>, code: number) {
    const lines = `${result.stdout}${result.stderr}`.split('\n').filter((line) => line.startsWith('FAIL'));
    expect(lines).toEqual([expect.stringMatching(new RegExp(`^FAIL: line \\d+ ended with status ${code}$`))]);
    expect(result.status).toBe(code);
  }

  it('prints one FAIL line when curl fails on a page after the container is ready', () => {
    const ready = "if (!args.includes('-D')) process.exit(0);";
    stub('curl', CURL.replace(ready, `${ready}\nprocess.exit(52);`));
    expectUnhandled(smoke(), 52);
  });

  it('prints one FAIL line when docker exec fails', () => {
    stub('docker', DOCKER.replace('exec) echo 101', 'exec) exit 126'));
    expectUnhandled(smoke(), 126);
  });

  it('fails when docker port prints a port and then fails', () => {
    stub('docker', DOCKER.replace('port) echo 0.0.0.0:49152', 'port) echo 0.0.0.0:49152; exit 1'));
    const result = smoke();
    const lines = `${result.stdout}${result.stderr}`.split('\n').filter((line) => line.startsWith('FAIL'));
    expect(lines).toEqual(['FAIL: container publishes port 8080']);
    expect(result.status).toBe(1);
  });

  it('prints the usage error when no image is given', () => {
    const result = smoke({}, []);
    expect(result.stderr).toContain('usage: smoke-image.sh <image-ref>');
    expect(result.stderr).not.toContain('FAIL: line');
    expect(result.status).toBe(1);
  });
});
