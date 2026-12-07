# artic.rs

Source for the artic.rs landing page and the artic docs. Built with Astro and Starlight;
the interactive parts of the landing page are React islands.

## Requirements

- Node 24 (see `.nvmrc`)
- pnpm 9

```sh
pnpm install
```

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Syncs the contributor docs, then starts the dev server. |
| `pnpm build` | Syncs the contributor docs, then builds the site into `dist/`. |
| `pnpm test` | Runs the unit and integration tests in `tests/` with Vitest. |
| `pnpm test:e2e` | Builds the site with `ROADMAP_OFFLINE=1` into `dist-e2e/`, serves it and runs the Playwright tests, then runs `test:e2e:newsletter`. |
| `pnpm test:e2e:newsletter` | Builds a copy with the newsletter form switched on into `dist-newsletter/` and runs the form tests against it. |

Every page gets its own link-preview card, rendered during the build at `/og/<page>.png`
by `src/pages/og/[...slug].png.ts` (layout in `src/lib/og.ts`). The landing card and each docs
card take their text from the landing page and the page's frontmatter `title` and `description`.

The e2e builds call `astro build` directly, so run `pnpm build` (or `pnpm dev`) once first
to sync the contributor docs.

## Contributor docs

The pages under `/docs/contributing/` come from the `docs/` folder of
[wolfware-labs/artic](https://github.com/wolfware-labs/artic). `pnpm dev` and `pnpm build`
copy them into `src/content/docs/docs/contributing/` before Astro runs. By default the
script makes a shallow clone of the repo's `main` branch. Set `ARTIC_REPO_DIR` to a local
checkout to use that instead:

```sh
ARTIC_REPO_DIR=../libs pnpm build
```

The synced folder is ignored by git. Don't edit it here; change the docs in the framework
repo.

## Environment variables

| Variable | Used for |
| --- | --- |
| `ARTIC_REPO_DIR` | Local checkout of wolfware-labs/artic to sync contributor docs from, instead of cloning. |
| `ROADMAP_OFFLINE` | When set, the roadmap uses `src/data/roadmap.snapshot.json` instead of the GitHub API. |
| `GITHUB_TOKEN` | Optional token for the roadmap's GitHub requests (milestones and issue search), to avoid the unauthenticated rate limit. |
| `PUBLIC_DOCSEARCH_APP_ID`, `PUBLIC_DOCSEARCH_API_KEY`, `PUBLIC_DOCSEARCH_INDEX` | Algolia DocSearch. All three must be set to turn it on; otherwise the docs use Starlight's built-in search. |
| `PUBLIC_MAILERLITE_ACTION` | MailerLite form endpoint. The newsletter signup only renders when this is set. |
| `ARTIC_OUT_DIR` | Build output directory. Defaults to `dist`. |

If any roadmap request fails or returns something unexpected, the build falls back to the
whole snapshot and logs a warning.

## Archiving a docs version

When a framework release ships, archive the current docs under its version:

```sh
version=1.2.3   # the framework release; v1.2.3 works too
node scripts/archive-version.mjs "$version"
```

The script adds a major.minor slug to `versions.json` and runs `pnpm build`, which makes
starlight-versions copy the current docs into a versioned snapshot under `src/content/`.
Contributor docs are left out of snapshots because they always track `main`. Commit
`versions.json` and the new files under `src/content/`.

## Deploying

Three workflows under `.github/workflows/` build and ship the site.

| Workflow | Runs on | What it does |
| --- | --- | --- |
| `ci.yml` | Pull requests to `main` | Runs the unit tests, the e2e tests and a smoke check of the Docker image. Nothing is pushed. |
| `deploy.yml` | Pushes to `main`, nightly at 06:23 UTC, a `roadmap-changed` dispatch, manual runs from `main` | Builds the site and the image, smoke-tests it and pushes it to Docker Hub. |
| `archive-docs.yml` | A `framework-release` dispatch, or a manual run | Archives the docs for a framework release and opens a pull request. |

On a push, the `release` job in `deploy.yml` runs semantic-release first. It tags
`vX.Y.Z` and creates the GitHub release; it doesn't commit anything. The `build` job
then installs and builds the site and uploads `dist/` as an artifact. The `publish` job
installs nothing: it downloads `dist/`, builds the image, smoke-tests it, logs in to
Docker Hub and pushes `docker.io/wolfware/artic-site` with these tags:

| Tag | When | Who uses it |
| --- | --- | --- |
| `<run number>` | Every deploy | The cluster, which picks up new images from Docker Hub. |
| `site-<version>` | HEAD has a release tag and the run is a push | People. |

There is no `latest` tag.

### Refreshing the roadmap

The roadmap counts come from GitHub when the site builds: the milestones API, and the
issue search for the open and closed issues of the current release's label
(`release:0.1` until every 0.1 issue is closed, then `release:0.2`, and so on). Once a
release of several milestones has shipped, the build also reads its label's closed
count, which its card in the grid shows. The framework repo's `roadmap-refresh.yml`
sends `roadmap-changed` when an issue's milestone or `release:*` label changes, or a
milestone itself changes. `deploy.yml` then runs as it does at night:
no release, and the image gets only its run-number tag. Each dispatch uses up a run
number. Every run shares the `deploy` concurrency group, which keeps a burst of them
to one running build and one queued. GitHub replaces the queued run with any newer
one, so a dispatch that arrives while a push run waits cancels it: the site still
gets main, but the release and the `site-<version>` tag wait for the next push.

`src/data/roadmap.snapshot.json` is the fallback the build uses offline or when GitHub
fails. Refresh it after the tracker changes: write the milestones, the current
release's counts and the label counts of each shipped release of several milestones
into it as `{ "milestones": [...], "current": { "release", "open", "closed" },
"released": [{ "release", "open": 0, "closed" }] }`. While 0.1 is current, `released`
is `[]`; the same closed search gives the counts once it has shipped.

```sh
gh api 'repos/wolfware-labs/artic/milestones?state=all&per_page=100' \
  --jq '[.[] | {number, title, url: .html_url, open: .open_issues, closed: .closed_issues}] | sort_by(.number)'
gh api -X GET search/issues -f q='repo:wolfware-labs/artic is:issue is:open label:"release:0.1"' \
  -f per_page=1 --jq .total_count
gh api -X GET search/issues -f q='repo:wolfware-labs/artic is:issue is:closed label:"release:0.1"' \
  -f per_page=1 --jq .total_count
```

The unit tests check the file: every milestone from M0 to M10 once, each with at least
one issue and a note, and counts that match the current release's milestones.

### Archiving from a framework release

The framework repo sends `framework-release` with the version in `client_payload`:

```sh
gh api repos/wolfware-labs/artic-docs/dispatches \
  -f event_type=framework-release \
  -f 'client_payload[version]=0.2.0'
```

The workflow archives the docs and opens a pull request titled
`docs: archive the 0.2 docs`. Pull requests opened with the workflow token don't trigger
`ci.yml`, so the workflow builds and tests the archive itself. It does that in a
`snapshot` job, which hands the new files under `src/content/` to a `pull-request` job
as a patch. That job installs nothing; `scripts/apply-archive.mjs` applies the patch
only if it adds new regular files under `src/content/docs/<slug>/` and
`src/content/versions/<slug>.json`, then adds the slug to `versions.json`, and the job
opens the pull request with the bot app's token. A patch release of a line
that is already archived, like 0.1.1 after 0.1.0, does nothing. To run it by hand, start
"Archive docs" from the Actions tab and enter the version.

### Checking the image locally

```sh
pnpm build && docker build -t artic-site:dev . && bash scripts/smoke-image.sh artic-site:dev
```

## Docs issues for closed framework issues

When an issue in the framework repo closes as completed or with `docs-workaround`, or
gets `docs-workaround` after it closed, its `docs-sync.yml` sends `docs-needed` with
the issue number, unless the issue's author closed it, is not on the team, and the
issue has no `docs-workaround`.
`.github/workflows/docs-sync.yml` here reads the issue and, if it changes what users
read, files an issue titled `docs: reflect artic#N` with the `docs-sync` label. The
body starts with an `<!-- artic-issue: N -->` line, links the issue and the pull
request that closed it, and asks for a docs change or a close with the reason. A docs
issue is never filed twice for one number, closed ones included. The rule is in
`scripts/lib/docs-issue.mjs`:

- An issue closed as completed files one, unless it is `type:bug`, `type:infra` or
  `type:test`.
- `docs-workaround` files one for a bug or a not-planned close too. `type:infra` and
  `type:test` never file, and neither does a duplicate.
- An issue its author closed themselves files nothing unless the author is on the
  team, or the issue has `docs-workaround`. GitHub reports the author as a team member
  only when their `wolfware-labs` membership is public, so team members should keep
  it public; a private membership makes their own closes skip.

A skip decided here shows as a warning on the run. A close the framework repo does
not send, such as an outsider closing their own issue or a team member with a
private membership closing theirs, shows only as a skipped job in that repo's
Actions tab, with no run here. A run that fails opens a `docs sync failed`
issue with the `docs-sync-failed` label, and comments on it for later failures; a
burst of failures can leave some without a comment, but every failed run shows in
the Actions tab. A failed run may have filed its docs issue before it failed:
check the run's log and the open issues titled `docs: reflect artic#N`, and if it
did, add the `docs-sync` label to that issue before rerunning, so the rerun does
not file a second one. Keep the `docs-sync` label and the marker line when editing
a docs issue, since the check for an existing one reads them. To see what would
happen for an issue without writing anything:

```sh
GITHUB_TOKEN="$(gh auth token)" DOCS_REPO=wolfware-labs/artic-docs ISSUE_NUMBER=417 \
  node scripts/docs-issue.mjs --dry-run
```
