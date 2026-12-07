// A closed artic issue as GitHub's REST API returns it, with only the fields the
// docs-sync rule reads. Shared by the unit tests and the fake GitHub the
// integration tests preload, so both describe the same issue.

/**
 * @param {Record<string, unknown>} [over]
 * @param {string[]} [labels]
 */
export const articIssue = (over = {}, labels = []) => ({
  number: 417,
  title: 'Document the watch command',
  html_url: 'https://github.com/wolfware-labs/artic/issues/417',
  state: 'closed',
  state_reason: 'completed',
  user: { login: 'author' },
  closed_by: { login: 'maintainer' },
  author_association: 'MEMBER',
  labels: labels.map((name) => ({ name })),
  ...over,
});
