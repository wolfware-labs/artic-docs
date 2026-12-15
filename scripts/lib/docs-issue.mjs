import { REPOSITORY } from '../../src/lib/seo.mjs';

/** The `owner/name` of the artic repository. */
const ARTIC = REPOSITORY.replace('https://github.com/', '');

/** The label that asks for a docs issue whatever the issue's type or close reason. */
export const DOCS_WORKAROUND = 'docs-workaround';

/** The label every docs issue carries; the dedup listing reads issues by it. */
export const DOCS_LABEL = 'docs-sync';

/**
 * The types of issue that never change what users read, `docs-workaround` or not.
 * The `type:` names stay until artic renames its labels to `kind/`.
 */
export const NO_DOCS_TYPES = ['type:infra', 'type:test', 'kind/infra', 'kind/test', 'kind/tracking'];

/** Who counts as the team when the author of an issue closes it themselves. artic copies it: see `docsDecision`. */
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
 *
 * The rule is written out in four places: here, this repository's README
 * ("Docs issues for closed framework issues"), the job `if:` of artic's
 * `.github/workflows/docs-sync.yml`, and artic's CONTRIBUTING.md ("Issues and
 * labels"); change all four together. The comment on that `if:` points here
 * and does not repeat the rule. The `if:` is a pre-filter: it must pass every
 * close, and every `docs-workaround` label added after a close, whose issue
 * this function files, since an event it stops never arrives here. It sends
 * nothing when a type label changes after the close, so an issue the new type
 * would file gets no docs issue; adding `docs-workaround` files it. A change
 * that makes the rule file more merges in artic first, then here; one that
 * makes it file less merges here first, then artic's `if:` and CONTRIBUTING.md.
 * @param {Record<string, any>} issue
 * @returns {{ file: boolean, reason?: string }}
 */
export function docsDecision(issue) {
  if (issue.pull_request) throw new Error(`#${issue.number} is a pull request, not an issue`);
  if (typeof issue.html_url !== 'string' || !issue.html_url.startsWith(`${REPOSITORY}/issues/`)) {
    throw new Error(`#${issue.number} is not an issue of ${ARTIC}`);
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
  if (labels.includes('type:bug') || labels.includes('kind/bug')) return skip(`a bug needs the ${DOCS_WORKAROUND} label to file`);
  return { file: true };
}

/** @param {string} reason */
function skip(reason) {
  return { file: false, reason };
}

/**
 * `text` on one line: control characters and line or paragraph separators
 * become spaces, so it can sit in a code span or a workflow command.
 * @param {unknown} text
 */
export function oneLine(text) {
  return String(text).replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ');
}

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
  return `\`${oneLine(text).replaceAll('`', '')}\``;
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
 * artic title, which anyone can write as another number's marker. The
 * listing also returns pull requests; those never match.
 * @template {{ title?: string, body?: string | null, pull_request?: unknown }} T
 * @param {T[]} issues
 * @param {number} number
 * @returns {T | undefined}
 */
export function findDocsIssue(issues, number) {
  const title = titleFor(number);
  const marker = markerFor(number);
  return issues.find(
    (issue) =>
      !issue.pull_request &&
      (issue.title === title ||
        (issue.body ?? '').split('\n').some((line) => line.replace(/\r$/, '') === marker)),
  );
}

const API = 'https://api.github.com';

/** The most pages of docs issues read before giving up, so a broken Link header cannot loop. */
export const MAX_PAGES = 50;

/** How long one request may take, as the roadmap fetch allows. */
export const TIMEOUT_MS = 10_000;

const CLOSER_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issue(number: $number) {
      timelineItems(itemTypes: [CLOSED_EVENT], last: 1) {
        nodes { ... on ClosedEvent { closer { ... on PullRequest { url } } } }
      }
    }
  }
}`;

/**
 * The four GitHub calls the sync makes, over an injected `fetch` so tests give
 * a fake. Every call throws on a status it did not expect.
 * @param {{ fetch: typeof globalThis.fetch, token?: string, docsRepo: string }} options
 */
export function githubApi({ fetch, token, docsRepo }) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(docsRepo ?? '')) {
    throw new Error(`Invalid docs repository: ${JSON.stringify(docsRepo)}`);
  }
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'artic-docs-sync' };
  if (token) headers.Authorization = `Bearer ${token}`;

  /** Sends one request and returns the response, which must carry `status`; a request that never completes names `what`. */
  async function send(url, init, status, what) {
    let res;
    try {
      res = await fetch(url, { ...init, headers: { ...headers, ...init.headers }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      throw new Error(`${what}: ${error.message}`);
    }
    if (res.status !== status) throw new Error(`GitHub answered ${res.status} for ${what}`);
    return res;
  }

  return {
    async issue(number) {
      const res = await send(`${API}/repos/${ARTIC}/issues/${number}`, {}, 200, `issue ${number}`);
      return res.json();
    },

    async closer(number) {
      const [owner, name] = ARTIC.split('/');
      const res = await send(
        `${API}/graphql`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: CLOSER_QUERY, variables: { owner, name, number } }),
        },
        200,
        `the closer of issue ${number}`,
      );
      const answer = await res.json();
      if (Array.isArray(answer.errors) && answer.errors.length) {
        throw new Error(`GraphQL refused the closer of issue ${number}: ${answer.errors.map((e) => e.message).join('; ')}`);
      }
      const nodes = answer.data?.repository?.issue?.timelineItems?.nodes;
      if (!Array.isArray(nodes)) throw new Error(`GraphQL returned no timeline for issue ${number}`);
      return nodes[0]?.closer?.url ?? null;
    },

    async docsIssues() {
      const issues = [];
      let url = `${API}/repos/${docsRepo}/issues?labels=${DOCS_LABEL}&state=all&per_page=100`;
      for (let page = 1; url; page += 1) {
        if (page > MAX_PAGES) throw new Error(`The docs issue listing runs past ${MAX_PAGES} pages`);
        const res = await send(url, {}, 200, 'the docs issue listing');
        const body = await res.json();
        if (!Array.isArray(body)) throw new Error('The docs issue listing is not an array');
        issues.push(...body);
        url = nextLink(res.headers.get('link'));
      }
      return issues;
    },

    async create(issue) {
      const res = await send(
        `${API}/repos/${docsRepo}/issues`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(issue) },
        201,
        'the new docs issue',
      );
      return res.json();
    },
  };
}

/**
 * The `rel="next"` address of a Link header, or null. It must stay on the API
 * host: the next request carries the token.
 * @param {string | null} header
 */
function nextLink(header) {
  const match = /<([^>]*)>;\s*rel="next"/.exec(header ?? '');
  if (!match) return null;
  if (!match[1].startsWith(`${API}/`)) throw new Error(`The next page is not on ${API.replace('https://', '')}`);
  return match[1];
}

/**
 * Files the docs issue for artic issue `number`, unless the decision skips it
 * or one is already filed. With `dryRun` it reads everything and writes
 * nothing. A closer that cannot be read only costs the pull request link.
 * @param {{ number: number, api: ReturnType<typeof githubApi>, dryRun?: boolean }} options
 * @returns {Promise<{ outcome: 'filed' | 'exists' | 'skipped' | 'would-file', reason?: string, url?: string, title?: string, body?: string, warnings: string[] }>}
 */
export async function syncDocsIssue({ number, api, dryRun = false }) {
  const warnings = [];
  const source = await api.issue(number);
  const decision = docsDecision(source);
  if (!decision.file) return { outcome: 'skipped', reason: decision.reason, warnings };

  // Listed before the closer is read: an issue that exists needs no link.
  const existing = findDocsIssue(await api.docsIssues(), number);
  if (existing) return { outcome: 'exists', url: existing.html_url, warnings };

  let closer = null;
  try {
    closer = await api.closer(number);
  } catch (error) {
    warnings.push(`The closing pull request could not be read, so the docs issue has no link to it: ${error.message}`);
  }
  const doc = docsIssue(source, closer);
  if (dryRun) return { outcome: 'would-file', title: doc.title, body: doc.body, warnings };

  const created = await api.create(doc);
  if (!(created.labels ?? []).some((label) => label.name === DOCS_LABEL)) {
    throw new Error(
      `Filed ${created.html_url} without the ${DOCS_LABEL} label, so a later run could not find it: add the ${DOCS_LABEL} label to it before rerunning`,
    );
  }
  return { outcome: 'filed', url: created.html_url, warnings };
}

/**
 * What the script prints for a result, one entry per line. Every outcome,
 * a skip included, exits 0. Warnings and skips are annotations
 * (`::warning::`), each flattened to one line.
 * @param {Awaited<ReturnType<typeof syncDocsIssue>>} result
 * @param {number} number
 * @returns {string[]}
 */
export function outcomeLines(result, number) {
  const lines = result.warnings.map((warning) => `::warning::${oneLine(warning)}`);
  switch (result.outcome) {
    case 'filed':
      lines.push(`Filed ${result.url} for artic#${number}`);
      break;
    case 'exists':
      lines.push(`artic#${number} already has ${result.url}`);
      break;
    case 'skipped':
      lines.push(`::warning::artic#${number} needs no docs issue: ${oneLine(result.reason)}`);
      break;
    case 'would-file':
      lines.push(`Would file "${result.title}" for artic#${number}:`, '', ...String(result.body).split('\n'));
      break;
  }
  return lines;
}
