// Files a docs issue for a closed artic issue. Run by .github/workflows/docs-sync.yml
// with ISSUE_NUMBER, DOCS_REPO and GITHUB_TOKEN set; `--dry-run` reads everything
// and writes nothing. Skips and warnings print as annotations on the run.
import { githubApi, issueNumber, outcomeLines, syncDocsIssue } from './lib/docs-issue.mjs';

try {
  const number = issueNumber(process.env.ISSUE_NUMBER);
  const api = githubApi({
    fetch: globalThis.fetch,
    token: process.env.GITHUB_TOKEN,
    docsRepo: process.env.DOCS_REPO,
  });
  const result = await syncDocsIssue({ number, api, dryRun: process.argv.includes('--dry-run') });

  const { lines, code } = outcomeLines(result, number);
  console.log(lines.join('\n'));
  process.exitCode = code;
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
