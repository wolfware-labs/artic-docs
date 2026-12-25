import { execFileSync } from 'node:child_process';

// The variables that tie git to one repository, such as GIT_DIR and GIT_INDEX_FILE.
const repositoryVars = execFileSync('git', ['rev-parse', '--local-env-vars'], { encoding: 'utf8' }).split('\n').filter(Boolean);

/**
 * The environment for a child that runs git. Git sets the variables above for
 * the commands of a hook, and they win over the current folder, so a test run
 * from a hook would otherwise work on that repository instead of its own.
 */
export function childEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const name of repositoryVars) delete env[name];
  return env;
}

/** Runs git in `cwd` and returns what it prints. */
export function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', env: childEnv() });
}
