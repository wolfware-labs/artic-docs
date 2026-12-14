import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { expect, it } from 'vitest';
import Outline from '../../src/components/docs/Outline.astro';

it('shows the outline status without a lead or a list when there are no headings', async () => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(Outline, {
    props: { purpose: 'A future guide.', headings: [] },
  });
  expect(html).toContain('Coming with artic 0.1');
  expect(html).toContain('A future guide.');
  expect(html).not.toContain('This page will cover:');
  expect(html).not.toMatch(/<ul\b/);
});
