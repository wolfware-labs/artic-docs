// Files a docs issue for a closed artic issue. Run by .github/workflows/docs-sync.yml
// with ISSUE_NUMBER, DOCS_REPO and GITHUB_TOKEN set; `--dry-run` reads everything
// and writes nothing. Skips and warnings print as annotations on the run.
import { githubApi, issueNumber, syncDocsIssue } from './lib/docs-issue.mjs';

/** One line of annotation text: a line break would end the workflow command early. */
const oneLine = (text) => String(text).replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ');

try {
  const number = issueNumber(process.env.ISSUE_NUMBER);
  const api = githubApi({
    fetch: globalThis.fetch,
    token: process.env.GITHUB_TOKEN,
    docsRepo: process.env.DOCS_REPO,
  });
  const result = await syncDocsIssue({ number, api, dryRun: process.argv.includes('--dry-run') });

  for (const warning of result.warnings) console.log(`::warning::${oneLine(warning)}`);
  switch (result.outcome) {
    case 'filed':
      console.log(`Filed ${result.url} for artic#${number}`);
      break;
    case 'exists':
      console.log(`artic#${number} already has ${result.url}`);
      break;
    case 'skipped':
      console.log(`::warning::artic#${number} needs no docs issue: ${oneLine(result.reason)}`);
      break;
    case 'would-file':
      console.log(`Would file "${result.title}" for artic#${number}:\n\n${result.body}`);
      break;
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
