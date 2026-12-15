import snapshot from '../data/roadmap.snapshot.json' with { type: 'json' };
import { milestoneNotes } from '../data/milestone-notes';
import { stages, type Stage } from '../data/stages';

export type Milestone = {
  number: number;
  title: string;
  url: string;
  open: number;
  closed: number;
};

export type MilestoneStatus = 'done' | 'in-progress' | 'planned';

export type Roadmap = { milestones: Milestone[] };

export const STATUS_LABEL: Record<MilestoneStatus, string> = {
  done: 'Done',
  'in-progress': 'In progress',
  planned: 'Planned',
};

const REPO = 'wolfware-labs/artic';
const SNAPSHOT_FILE = 'src/data/roadmap.snapshot.json';
const ENDPOINT = `https://api.github.com/repos/${REPO}/milestones?state=all&per_page=100`;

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

function stageOf(title: string) {
  const { code, n, name } = parseTitle(title);
  if (n === undefined) return undefined;
  const stage = stages.find((candidate) => candidate.codes.includes(n));
  return stage && { stage, code, n, name };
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

/** Validate offline milestone data and identify a malformed field in the build error. */
export function parseSnapshot(raw: unknown): Roadmap {
  const fail = (field: string): never => {
    throw new Error(`${SNAPSHOT_FILE}: ${field} is missing or malformed. See "Refreshing the roadmap" in the README.`);
  };
  if (typeof raw !== 'object' || raw === null) return fail('the top-level object');
  const { milestones } = raw as Record<string, unknown>;
  if (!Array.isArray(milestones) || milestones.length === 0) return fail('milestones');
  if (!milestones.every(isMilestone)) {
    return fail(`milestones[${milestones.findIndex((row) => !isMilestone(row))}]`);
  }
  return { milestones };
}

const fallback = parseSnapshot(snapshot);

type Options = {
  fetch?: typeof globalThis.fetch;
  token?: string | undefined;
};

/** Fetch and validate the tracker milestones in GitHub number order. */
export async function fetchRoadmap({
  fetch = globalThis.fetch,
  token = process.env.GITHUB_TOKEN,
}: Options = {}): Promise<Roadmap> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'artic-site',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(ENDPOINT, { headers, signal: AbortSignal.timeout(10_000) });
  if (response.status !== 200) throw new Error(`GitHub answered ${response.status} for ${ENDPOINT}`);
  const body: unknown = await response.json();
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
  return { milestones };
}

/**
 * Use the committed snapshot when offline, when the request fails, or when the live
 * tracker has no milestone of the featured stage.
 */
export async function loadRoadmap(options: Options = {}): Promise<Roadmap> {
  if (process.env.ROADMAP_OFFLINE) return fallback;
  try {
    const live = await fetchRoadmap(options);
    const featured = live.milestones.some(({ title }) => stageOf(title)?.stage.feature);
    if (!featured) throw new Error('the live tracker contains no MVP milestone');
    return live;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.warn(`roadmap: using the committed snapshot (${reason})`);
    return fallback;
  }
}

/** Sum milestone issue counts and round the combined completion percentage down. */
export function progress(milestones: ReadonlyArray<Pick<Milestone, 'open' | 'closed'>>) {
  let closed = 0;
  let total = 0;
  for (const milestone of milestones) {
    closed += milestone.closed;
    total += milestone.open + milestone.closed;
  }
  return { closed, total, percent: total === 0 ? 0 : Math.floor(100 * closed / total) };
}

export type RoadmapItem = Milestone & {
  code: string;
  n: number;
  name: string;
  status: MilestoneStatus;
  total: number;
  percent: number;
  note: string;
};

/** A configured stage paired with its matching tracker milestones in display order. */
type RoadmapStage = Stage & { items: RoadmapItem[] };

/** Group milestones by numeric M-code, warn about missing assignments, and omit empty stages. */
export function roadmapView({ milestones }: Roadmap): RoadmapStage[] {
  const byCode = new Map<number, RoadmapItem[]>();
  for (const milestone of milestones) {
    const match = stageOf(milestone.title);
    if (!match) {
      console.warn(`roadmap: no stage for milestone "${milestone.title}"`);
      continue;
    }
    const { code, n, name } = match;
    const items = byCode.get(n) ?? [];
    items.push({
      ...milestone,
      ...progress([milestone]),
      code,
      n,
      name,
      status: milestoneStatus(milestone),
      note: milestoneNotes[milestone.number] ?? '',
    });
    byCode.set(n, items);
  }

  const populated: RoadmapStage[] = [];
  for (const stage of stages) {
    const items = stage.codes.flatMap((code) => {
      const matches = byCode.get(code);
      if (matches) return matches.sort((a, b) => a.number - b.number);
      console.warn(`roadmap: ${stage.name} has no tracker milestone for M${code}`);
      return [];
    });
    if (items.length) populated.push({ ...stage, items });
  }
  return populated;
}

/** What a grid card says for its state, and whether it draws a progress bar. */
export function cardCopy(m: { status: MilestoneStatus; closed: number; total: number }): {
  label: string;
  count: string;
  bar: boolean;
} {
  return {
    label: STATUS_LABEL[m.status],
    count: m.status === 'planned' ? issueCount(m.total) : progressCount(m),
    bar: m.status === 'in-progress',
  };
}

/** "7 of 18 issues": the count a track item and a started card show. */
export function progressCount(m: { closed: number; total: number }): string {
  return `${m.closed} of ${issueCount(m.total)}`;
}
