import { REPOSITORY } from '../../src/lib/seo.mjs';

/** The label that asks for a docs issue whatever the issue's type or close reason. */
export const DOCS_WORKAROUND = 'docs-workaround';

/** The label every docs issue carries; the dedup listing reads issues by it. */
export const DOCS_LABEL = 'docs-sync';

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

/** Control characters and line or paragraph separators, none of which may reach a one-line code span. */
const LINE_BREAKERS = /[\p{Cc}\p{Zl}\p{Zp}]/gu;

/** The title of the docs issue for artic issue `number`. */
const titleFor = (number) => `docs: reflect artic#${number}`;

/** The first body line of the docs issue for artic issue `number`. */
const markerFor = (number) => `<!-- artic-issue: ${number} -->`;

/**
 * Text of ours or the issue's, as one inert code span: line breaks and other
 * control characters become spaces and backticks go, so the span stays on its
 * line, cannot close early, and renders no mention or link.
 * @param {string} text
 */
function codeSpan(text) {
  return `\`${String(text).replace(LINE_BREAKERS, ' ').replaceAll('`', '')}\``;
}

/**
 * The docs issue to file for artic issue `issue`: its title, body and labels.
 * `closer` is the address of the pull request that closed it, or null.
 * @param {Record<string, any>} issue
 * @param {string | null} closer
 */
export function docsIssue(issue, closer) {
  const labels = (issue.labels ?? []).map((label) => codeSpan(label.name));
  const lines = [markerFor(issue.number), issue.html_url, '', `Title: ${codeSpan(issue.title)}`];
  if (labels.length) lines.push(`Labels: ${labels.join(', ')}`);
  if (closer) lines.push(`Closed by ${closer}`);
  lines.push(
    '',
    'Check whether the user docs describe what this issue changed. Update them if not, or close this issue with the reason when nothing needs to change.',
  );
  return { title: titleFor(issue.number), body: lines.join('\n'), labels: [DOCS_LABEL] };
}

/**
 * The docs issue already filed for artic issue `number`, open or closed: the
 * one with the generated title, or with the marker as a whole body line. A
 * marker inside a longer line does not count, since the body also carries the
 * artic title, which anyone can write as another number's marker.
 * @param {{ title?: string, body?: string | null }[]} issues
 * @param {number} number
 */
export function findDocsIssue(issues, number) {
  const title = titleFor(number);
  const marker = markerFor(number);
  return issues.find(
    (issue) =>
      issue.title === title ||
      (issue.body ?? '').split('\n').some((line) => line.replace(/\r$/, '') === marker),
  );
}
