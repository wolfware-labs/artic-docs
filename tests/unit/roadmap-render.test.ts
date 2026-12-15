import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it, vi } from 'vitest';
import type { Roadmap } from '../../src/lib/milestones';
import snapshot from '../../src/data/roadmap.snapshot.json';

const data = vi.hoisted(() => ({ roadmap: undefined as Roadmap | undefined }));
vi.mock('../../src/lib/milestones', async (load) => ({
  ...(await load<typeof import('../../src/lib/milestones')>()),
  loadRoadmap: async () => data.roadmap,
}));

/** Each heading level that comes more than one below the heading before it. */
function skippedLevels(html: string): string[] {
  const levels = [...html.matchAll(/<h([1-6])\b/g)].map(([, n]) => Number(n));
  return levels.flatMap((n, i) =>
    i > 0 && n > levels[i - 1] + 1 ? [`h${levels[i - 1]} to h${n}`] : [],
  );
}

async function render(roadmap: Roadmap): Promise<string> {
  data.roadmap = roadmap;
  const { default: Roadmap } = await import('../../src/components/landing/Roadmap.astro');
  const container = await AstroContainer.create();
  return container.renderToString(Roadmap);
}

describe('the roadmap stages', () => {
  it('renders three named stages, the freeze as prose and only Web’s own figures under 1.0', async () => {
    const milestones = snapshot.milestones.map((m) =>
      m.number === 11 ? { ...m, open: 7, closed: 3 } : m);
    const html = await render({ ...snapshot, milestones });
    expect(skippedLevels(html)).toEqual([]);
    expect([...html.matchAll(/<h3[^>]*>(.*?)<\/h3>/gs)].map((m) => m[1].trim()))
      .toEqual(['MVP', 'Feature complete', '1.0']);
    const feature = html.split('id="feature-complete"')[1].split('</section>')[0];
    expect(feature).not.toContain('class="pct"');
    const stable = html.split('id="stable"')[1].split('</section>')[0];
    expect(stable).toContain('The public API will freeze at 1.0. The freeze has no tracking milestone yet.');
    expect(stable).toContain('M8 · In progress');
    expect(stable.match(/role="img"/g)).toHaveLength(1);
    expect(stable).toContain('3 of 10 issues');
    expect(stable).not.toContain('class="pct"');
    expect(stable.match(/data-status=/g)).toHaveLength(1);
  });

  it('keeps finished milestones in their stage and displays their Done state', async () => {
    const milestones = snapshot.milestones.map((m) => ({ ...m, open: 0, closed: m.open + m.closed }));
    const html = await render({ ...snapshot, milestones });
    expect(html).toContain('100%');
    expect(html).toMatch(/M5 · Done/);
    expect(html).toContain('ice-facets');
    expect(html.match(/data-status="done"/g)).toHaveLength(milestones.length);
  });

  it('can render without an MVP track or any populated stages', async () => {
    const web = snapshot.milestones.find((m) => m.number === 11)!;
    for (const milestones of [[web], []]) {
      const html = await render({ ...snapshot, milestones });
      expect(html).not.toContain('class="track"');
      expect(html).not.toContain('id="mvp"');
      expect(html.includes('id="stable"')).toBe(milestones.length > 0);
    }
  });
});
