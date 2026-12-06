// Preloaded with `node --import` to stand in for GitHub: it replaces
// globalThis.fetch with answers shaped like the real ones (a REST issue, a
// GraphQL timeline, a REST listing of docs issues) and appends each request as
// `METHOD url` to the file named by FAKE_GITHUB_LOG. FAKE_GITHUB_LABELS is a
// comma list of labels on the artic issue.
import { appendFileSync } from 'node:fs';

const labels = (process.env.FAKE_GITHUB_LABELS ?? '').split(',').filter(Boolean);
const articIssue = {
  number: 417,
  title: 'Document the watch command',
  html_url: 'https://github.com/wolfware-labs/artic/issues/417',
  state: 'closed',
  state_reason: 'completed',
  user: { login: 'author' },
  closed_by: { login: 'maintainer' },
  author_association: 'MEMBER',
  labels: labels.map((name) => ({ name })),
  pull_request: undefined,
};
const timeline = {
  data: {
    repository: {
      issue: { timelineItems: { nodes: [{ closer: { url: 'https://github.com/wolfware-labs/artic/pull/420' } }] } },
    },
  },
};

globalThis.fetch = async (url, init = {}) => {
  const method = init.method ?? 'GET';
  appendFileSync(process.env.FAKE_GITHUB_LOG, `${method} ${url}\n`);
  const reply = (status, body) => new Response(JSON.stringify(body), { status });
  if (method === 'GET' && url === 'https://api.github.com/repos/wolfware-labs/artic/issues/417') return reply(200, articIssue);
  if (method === 'POST' && url === 'https://api.github.com/graphql') return reply(200, timeline);
  if (method === 'GET' && url.startsWith('https://api.github.com/repos/wolfware-labs/artic-docs/issues?')) return reply(200, []);
  if (method === 'POST' && url === 'https://api.github.com/repos/wolfware-labs/artic-docs/issues') {
    return reply(201, {
      number: 9,
      html_url: 'https://github.com/wolfware-labs/artic-docs/issues/9',
      labels: [{ name: 'docs-sync' }],
    });
  }
  return reply(404, { message: 'Not Found' });
};
