import snapshot from '../data/roadmap.snapshot.json' with { type: 'json' };
import {
  milestoneNotes,
  releaseCopy,
  releaseNotes,
  type ReleaseCopy,
  type ReleaseNote,
} from '../data/milestone-notes';
import { REPOSITORY } from './seo.mjs';

export type Milestone = {
  number: number;
  title: string;
  url: string;
  open: number;
  closed: number;
};

export type MilestoneStatus = 'done' | 'in-progress' | 'planned';

/** A release ("0.2") with the open and closed counts of its label. */
export type ReleaseCounts = { release: string; open: number; closed: number };

/** What one build reads from GitHub, or from the committed snapshot. */
export type Roadmap = { milestones: Milestone[]; current: ReleaseCounts };

/** The label every issue of a release carries: `release:0.1`, `release:0.2`. */
export const releaseLabel = (release: string) => `release:${release}`;

/** The last milestone code on the 0.1 track: M0 to M4. */
export const MVP_LAST_CODE = 4;

export const STATUS_LABEL: Record<MilestoneStatus, string> = {
  done: 'Done',
  'in-progress': 'In progress',
  planned: 'Planned',
};

const REPO = 'wolfware-labs/artic';
const SNAPSHOT_FILE = 'src/data/roadmap.snapshot.json';
const ENDPOINT = `https://api.github.com/repos/${REPO}/milestones?state=all&per_page=100`;
const SEARCH = 'https://api.github.com/search/issues';

export function milestoneStatus(m: Milestone): MilestoneStatus {
  if (m.closed > 0 && m.open === 0) return 'done';
  if (m.closed > 0) return 'in-progress';
  return 'planned';
}

/**
 * "M10 Language server" becomes { code: "M10", n: 10, name: "Language server" }. A title
 * without a code keeps its whole text as the name, with `n` undefined.
 */
export function parseTitle(title: string): { code: string; n: number | undefined; name: string } {
  const match = /^(M(\d+))\s+(.+)$/.exec(title.trim());
  return match
    ? { code: match[1], n: Number(match[2]), name: match[3] }
    : { code: '', n: undefined, name: title.trim() };
}

/** The release a milestone ships in: 0.1 up to M4, then one minor release each. */
export function releaseOf(n: number): string {
  return n <= MVP_LAST_CODE ? '0.1' : `0.${n - (MVP_LAST_CODE - 1)}`;
}

/** "1 issue", "9 issues". */
export function issueCount(n: number): string {
  return `${n} ${n === 1 ? 'issue' : 'issues'}`;
}

/** "milestones M0 to M4" for a track of several, "milestone M5" for a release of one. */
export function trackSpan(track: { code: string }[]): string {
  const first = track[0].code;
  const last = track[track.length - 1].code;
  return track.length === 1 ? `milestone ${first}` : `milestones ${first} to ${last}`;
}

const isCount = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;

type ApiMilestone = {
  number: number;
  title: string;
  html_url: string;
  open_issues: number;
  closed_issues: number;
};

function isApiMilestone(m: unknown): m is ApiMilestone {
  if (typeof m !== 'object' || m === null) return false;
  const x = m as Record<string, unknown>;
  return (
    Number.isInteger(x.number) &&
    isCount(x.open_issues) &&
    isCount(x.closed_issues) &&
    typeof x.title === 'string' &&
    typeof x.html_url === 'string'
  );
}

function isMilestone(m: unknown): m is Milestone {
  if (typeof m !== 'object' || m === null) return false;
  const x = m as Record<string, unknown>;
  return (
    Number.isInteger(x.number) &&
    isCount(x.open) &&
    isCount(x.closed) &&
    typeof x.title === 'string' &&
    typeof x.url === 'string'
  );
}

/** Checks the committed snapshot; a bad one fails the build with the field named. */
export function parseSnapshot(raw: unknown): Roadmap {
  const fail = (field: string): never => {
    throw new Error(
      `${SNAPSHOT_FILE}: ${field} is missing or malformed; ` +
        `rebuild the file as the README's "Refreshing the roadmap" says`,
    );
  };
  if (typeof raw !== 'object' || raw === null) return fail('the top-level object');
  const { milestones, current } = raw as Record<string, unknown>;
  if (!Array.isArray(milestones) || milestones.length === 0) return fail('milestones');
  milestones.forEach((m, i) => {
    if (!isMilestone(m)) fail(`milestones[${i}]`);
  });
  if (typeof current !== 'object' || current === null) return fail('current');
  const { release, open, closed } = current as Record<string, unknown>;
  if (typeof release !== 'string' || !/^\d+\.\d+$/.test(release)) return fail('current.release');
  // The page draws the current release's milestones on its track, so it must have one.
  const ships = (m: Milestone) => {
    const { n } = parseTitle(m.title);
    return n !== undefined && releaseOf(n) === release;
  };
  if (!(milestones as Milestone[]).some(ships)) return fail('current.release');
  if (!isCount(open)) return fail('current.open');
  if (!isCount(closed)) return fail('current.closed');
  return {
    milestones: [...(milestones as Milestone[])].sort((a, b) => a.number - b.number),
    current: { release, open, closed },
  };
}

const fallback = parseSnapshot(snapshot);

type GetJson = (url: string) => Promise<unknown>;

type State = 'open' | 'closed';

/** The count of a release's issues in one state, from the search API's `total_count`. */
export async function releaseCount(release: string, state: State, get: GetJson): Promise<number> {
  const label = releaseLabel(release);
  const params = new URLSearchParams({
    q: `repo:${REPO} is:issue label:"${label}" is:${state}`,
    per_page: '1',
  });
  const body = await get(`${SEARCH}?${params}`);
  const what = `${label} ${state} search`;
  if (typeof body !== 'object' || body === null) throw new Error(`${what}: not an object`);
  const { total_count, incomplete_results } = body as Record<string, unknown>;
  if (incomplete_results !== false) throw new Error(`${what}: results may be incomplete`);
  if (!isCount(total_count)) throw new Error(`${what}: bad total_count`);
  return total_count;
}

/**
 * The release the big card tracks: the earliest of `releases` (in order) whose label still
 * has open issues, or the last one once every issue is closed. Asks one release at a time,
 * so a build sends two searches while 0.1 is open.
 */
export async function currentRelease(
  releases: string[],
  count: (release: string, state: State) => Promise<number>,
): Promise<ReleaseCounts> {
  if (releases.length === 0) throw new Error('no release to track');
  for (const [i, release] of releases.entries()) {
    const open = await count(release, 'open');
    if (open > 0 || i === releases.length - 1) {
      return { release, open, closed: await count(release, 'closed') };
    }
  }
  throw new Error('unreachable');
}

/** The releases the coded milestones ship in, in code order, each once. */
function releasesOf(milestones: Milestone[]): string[] {
  const codes = milestones
    .map((m) => parseTitle(m.title).n)
    .filter((n): n is number => n !== undefined)
    .sort((a, b) => a - b);
  return [...new Set(codes.map(releaseOf))];
}

type Options = {
  fetch?: typeof globalThis.fetch;
  token?: string | undefined;
};

/** Reads the milestones and the current release's counts from GitHub; throws on any surprise. */
export async function fetchRoadmap({
  fetch = globalThis.fetch,
  token = process.env.GITHUB_TOKEN,
}: Options = {}): Promise<Roadmap> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'artic-site',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const get: GetJson = async (url) => {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
    if (res.status !== 200) throw new Error(`GitHub answered ${res.status} for ${url}`);
    const body: unknown = await res.json();
    return body;
  };
  const body = await get(ENDPOINT);
  if (!Array.isArray(body) || body.length === 0 || !body.every(isApiMilestone)) {
    throw new Error('unexpected milestones response shape');
  }
  const milestones = body
    .map((m) => ({
      number: m.number,
      title: m.title,
      url: m.html_url,
      open: m.open_issues,
      closed: m.closed_issues,
    }))
    .sort((a, b) => a.number - b.number);
  const current = await currentRelease(releasesOf(milestones), (release, state) =>
    releaseCount(release, state, get),
  );
  return { milestones, current };
}

/**
 * The roadmap for this build: live from GitHub, or the whole committed snapshot when
 * ROADMAP_OFFLINE is set or any request fails, so the page never mixes the two.
 */
export async function loadRoadmap(options: Options = {}): Promise<Roadmap> {
  if (process.env.ROADMAP_OFFLINE) return fallback;
  try {
    return await fetchRoadmap(options);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.warn(`roadmap: using the committed snapshot (${reason})`);
    return fallback;
  }
}

const percentOf = (closed: number, total: number) =>
  total === 0 ? 0 : Math.floor((100 * closed) / total);

export type RoadmapItem = Milestone & {
  code: string;
  n: number;
  name: string;
  status: MilestoneStatus;
  total: number;
  percent: number;
  release: string;
  note: string;
};

/** A release of several milestones that has shipped, shown as one card in the grid. */
export type ShippedRelease = {
  release: string;
  /** "M0\u2013M4": its first and last milestone codes. */
  code: string;
  name: string;
  note: string;
  closed: number;
  total: number;
  /** The issue list of its label. */
  url: string;
};

/** Orders releases: "0.2" before "0.10". */
const releaseOrder = (a: string, b: string) => {
  const [x, y] = [a, b].map((r) => r.split('.').map(Number));
  return x[0] - y[0] || x[1] - y[1];
};

export type RoadmapView = {
  current: { release: string; closed: number; total: number; percent: number };
  /** The current release's milestones, in code order. */
  track: RoadmapItem[];
  /**
   * The milestones after 0.1, in code order, released ones included, except those a
   * shipped release card stands for.
   */
  after: RoadmapItem[];
  /** Releases of several milestones that shipped before the current one, oldest first. */
  shipped: ShippedRelease[];
  /** The big card's words for the current release; none until they are written. */
  copy: ReleaseCopy | undefined;
};

/** The view the roadmap section renders, in M-code order (not GitHub's numbering). */
export function roadmapView(
  { milestones, current }: Roadmap,
  notes: Record<number, string> = milestoneNotes,
  releases: Record<string, ReleaseNote> = releaseNotes,
  copies: Record<string, ReleaseCopy> = releaseCopy,
): RoadmapView {
  const items: RoadmapItem[] = [];
  const uncoded: string[] = [];
  for (const m of milestones) {
    const { code, n, name } = parseTitle(m.title);
    if (n === undefined) {
      uncoded.push(m.title);
      continue;
    }
    const total = m.open + m.closed;
    items.push({
      ...m,
      code,
      n,
      name,
      status: milestoneStatus(m),
      total,
      percent: percentOf(m.closed, total),
      release: releaseOf(n),
      note: notes[m.number] ?? '',
    });
  }
  if (uncoded.length > 0) {
    console.warn(`roadmap: left out milestones with no M-code: ${uncoded.join(', ')}`);
  }
  items.sort((a, b) => a.n - b.n || a.number - b.number);
  const total = current.open + current.closed;
  const shipped = shippedReleases(items, current.release, releases);
  // A shipped release card stands for its milestones, so the grid does not repeat them.
  const frozen = new Set(shipped.map((r) => r.release));
  return {
    current: {
      release: current.release,
      closed: current.closed,
      total,
      percent: percentOf(current.closed, total),
    },
    track: items.filter((m) => m.release === current.release),
    shipped,
    copy: copies[current.release],
    after: items.filter((m) => m.n > MVP_LAST_CODE && !frozen.has(m.release)),
  };
}

/** A card's state label after 0.1: a finished milestone has shipped in its release. */
const CARD_LABEL: Record<MilestoneStatus, string> = {
  done: 'Released',
  'in-progress': 'In progress',
  planned: 'Planned',
};

/** What a grid card says for its state, and whether it draws a progress bar. */
export function cardCopy(m: { status: MilestoneStatus; closed: number; total: number }): {
  label: string;
  count: string;
  bar: boolean;
} {
  return {
    label: CARD_LABEL[m.status],
    count: m.status === 'planned' ? issueCount(m.total) : progressCount(m),
    bar: m.status === 'in-progress',
  };
}

/** "7 of 18 issues": the count a track item and a started card show. */
export function progressCount(m: { closed: number; total: number }): string {
  return `${m.closed} of ${issueCount(m.total)}`;
}

function shippedReleases(
  items: RoadmapItem[],
  current: string,
  releases: Record<string, ReleaseNote>,
): ShippedRelease[] {
  const groups = new Map<string, RoadmapItem[]>();
  for (const m of items) groups.set(m.release, [...(groups.get(m.release) ?? []), m]);
  const uncopied: string[] = [];
  const shipped = [...groups]
    .filter(([release, ms]) => ms.length > 1 && releaseOrder(release, current) < 0)
    .sort(([a], [b]) => releaseOrder(a, b))
    .map(([release, ms]) => {
      // Live tracker data can ship a release before its words are written (a second
      // milestone with a released code), and a GitHub change never fails a build. The
      // unit tests hold the committed snapshot to having copy for each one.
      const copy = releases[release] ?? {
        name: `artic ${release}`,
        text: ms.map((m) => m.note).filter(Boolean).join(' '),
      };
      if (!releases[release]) uncopied.push(release);
      const query = encodeURIComponent(`label:"${releaseLabel(release)}"`);
      const [first, last] = [ms[0].code, ms[ms.length - 1].code];
      return {
        release,
        code: first === last ? first : `${first}\u2013${last}`,
        name: copy.name,
        note: copy.text,
        closed: ms.reduce((n, m) => n + m.closed, 0),
        total: ms.reduce((n, m) => n + m.total, 0),
        url: `${REPOSITORY}/issues?q=${query}`,
      };
    });
  if (uncopied.length > 0) {
    console.warn(
      `roadmap: shipped releases with no card copy, shown with their milestones' notes: ${uncopied.join(', ')}; add them to releaseNotes in src/data/milestone-notes.ts`,
    );
  }
  return shipped;
}
