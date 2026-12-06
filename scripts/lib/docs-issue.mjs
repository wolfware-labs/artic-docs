import { REPOSITORY } from '../../src/lib/seo.mjs';

/** The label that asks for a docs issue whatever the issue's type or close reason. */
export const DOCS_WORKAROUND = 'docs-workaround';

/** The types of issue that never change what users read, `docs-workaround` or not. */
export const NO_DOCS_TYPES = ['type:infra', 'type:test'];

/** Who counts as the team when the author of an issue closes it themselves. */
const TEAM = ['OWNER', 'MEMBER', 'COLLABORATOR'];

/** The most an issue number can be: GitHub's GraphQL `Int` is 32-bit. */
const MAX_ISSUE_NUMBER = 2147483647;

/**
 * Parses the issue number a dispatch carries. Only plain digits count, so a
 * missing value, `007`, `7.0`, `1e3` or JSON text never reaches a request.
 * @param {string | undefined | null} text
 * @returns {number}
 */
export function issueNumber(text) {
  if (typeof text !== 'string' || !/^[1-9][0-9]*$/.test(text) || Number(text) > MAX_ISSUE_NUMBER) {
    throw new Error(`Invalid issue number: ${JSON.stringify(text)}`);
  }
  return Number(text);
}

/**
 * Decides whether a closed artic issue needs a docs issue. `issue` is the REST
 * issue object. Returns `{ file: true }` or `{ file: false, reason }`; every
 * reason is fixed text, never the issue's own title or label, so it is safe to
 * print as a workflow command. Throws for what is not an artic issue.
 * @param {Record<string, any>} issue
 * @returns {{ file: true } | { file: false, reason: string }}
 */
export function docsDecision(issue) {
  if (issue.pull_request) throw new Error(`#${issue.number} is a pull request, not an issue`);
  if (typeof issue.html_url !== 'string' || !issue.html_url.startsWith(`${REPOSITORY}/issues/`)) {
    throw new Error(`#${issue.number} is not an issue of ${REPOSITORY.replace('https://github.com/', '')}`);
  }
  const labels = (issue.labels ?? []).map((label) => String(label.name).toLowerCase());
  if (issue.state !== 'closed') return skip('the issue is still open');
  if (issue.state_reason === 'duplicate') return skip('the issue was closed as a duplicate');
  const never = NO_DOCS_TYPES.find((type) => labels.includes(type));
  if (never) return skip(`${never} issues never change what users read`);
  if (labels.includes(DOCS_WORKAROUND)) return { file: true };
  if (issue.state_reason !== 'completed') return skip('the issue was not closed as completed');
  const author = issue.user?.login;
  if (author && issue.closed_by?.login === author && !TEAM.includes(issue.author_association)) {
    return skip('the issue was closed by its author, who is not on the team');
  }
  if (labels.includes('type:bug')) return skip(`a bug needs the ${DOCS_WORKAROUND} label to file`);
  return { file: true };
}

/** @param {string} reason */
function skip(reason) {
  return { file: false, reason };
}
