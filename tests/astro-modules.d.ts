// tsc reads no .astro file, so it cannot type a component import. Tests import components
// only to render them with the container API, which takes this type.
declare module '*.astro' {
  import type { experimental_AstroContainer } from 'astro/container';
  const component: Parameters<experimental_AstroContainer['renderToString']>[0];
  export default component;
}
