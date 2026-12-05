import snapshot from '../data/roadmap.snapshot.json' with { type: 'json' };
import { milestoneNotes } from '../data/milestone-notes';

export type Milestone = {
  number: number;
  title: string;
  url: string;
  open: number;
  closed: number;
};

export type MilestoneStatus = 'done' | 'in-progress' | 'planned';

/** Open and closed issue counts of the 0.1 release label. */
export type ReleaseCounts = { open: number; closed: number };

/** What one build reads from GitHub, or from the committed snapshot. */
export type Roadmap = { milestones: Milestone[]; release: ReleaseCounts };

/** The label every 0.1 issue carries; the 0.1 card counts it. */
export const RELEASE_LABEL = 'release:0.1';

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
  const { milestones, release } = raw as Record<string, unknown>;
  if (!Array.isArray(milestones) || milestones.length === 0) return fail('milestones');
  milestones.forEach((m, i) => {
    if (!isMilestone(m)) fail(`milestones[${i}]`);
  });
  if (typeof release !== 'object' || release === null) return fail('release');
  const { open, closed } = release as Record<string, unknown>;
  if (!isCount(open)) return fail('release.open');
  if (!isCount(closed)) return fail('release.closed');
  return {
    milestones: [...(milestones as Milestone[])].sort((a, b) => a.number - b.number),
    release: { open, closed },
  };
}

const fallback = parseSnapshot(snapshot);

type GetJson = (url: string) => Promise<unknown>;

/** The count of 0.1 issues in one state, from the search API's `total_count`. */
export async function releaseCount(state: 'open' | 'closed', get: GetJson): Promise<number> {
  const params = new URLSearchParams({
    q: `repo:${REPO} is:issue label:"${RELEASE_LABEL}" is:${state}`,
    per_page: '1',
  });
  const body = await get(`${SEARCH}?${params}`);
  if (typeof body !== 'object' || body === null) throw new Error(`${state} search: not an object`);
  const { total_count, incomplete_results } = body as Record<string, unknown>;
  if (incomplete_results !== false) throw new Error(`${state} search: results may be incomplete`);
  if (!isCount(total_count)) throw new Error(`${state} search: bad total_count`);
  return total_count;
}

type Options = {
  fetch?: typeof globalThis.fetch;
  token?: string | undefined;
};

/** Reads the milestones and the 0.1 counts from GitHub; throws on any surprise. */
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
  const [body, open, closed] = await Promise.all([
    get(ENDPOINT),
    releaseCount('open', get),
    releaseCount('closed', get),
  ]);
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
  return { milestones, release: { open, closed } };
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

export type RoadmapView = {
  release: { closed: number; total: number; percent: number };
  /** M0 to MVP_LAST_CODE, in code order. */
  track: RoadmapItem[];
  /** The milestones after 0.1, in code order. */
  after: RoadmapItem[];
};

/** The view the roadmap section renders, in M-code order (not GitHub's numbering). */
export function roadmapView(
  { milestones, release }: Roadmap,
  notes: Record<number, string> = milestoneNotes,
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
  const total = release.open + release.closed;
  return {
    release: { closed: release.closed, total, percent: percentOf(release.closed, total) },
    track: items.filter((m) => m.n <= MVP_LAST_CODE),
    after: items.filter((m) => m.n > MVP_LAST_CODE),
  };
}
