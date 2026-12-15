export type Stage = {
  id: 'mvp' | 'feature-complete' | 'stable';
  name: string;
  codes: number[];
  description?: string;
};

export const stages: Stage[] = [
  {
    id: 'mvp',
    name: 'MVP',
    codes: [0, 1, 2, 3, 4],
    description: 'Build and style a real desktop app in XAML and Rust.',
  },
  { id: 'feature-complete', name: 'Feature complete', codes: [5, 6, 7, 9, 10] },
  {
    id: 'stable',
    name: '1.0',
    codes: [8],
    description: 'The public API will freeze at 1.0. The freeze has no tracking milestone yet.',
  },
];

export const mvpPlatforms = 'Windows, macOS and Linux.';

export const mvpHighlights = [
  {
    title: 'XAML: hot reload, then compile',
    text: 'While you develop, XAML loads at run time and edits show up live. Release builds compile it into Rust.',
  },
  {
    title: 'Real input',
    text: 'Button, TextBox with IME, ScrollViewer, focus, routed events.',
  },
  {
    title: 'MVVM',
    text: 'Typed bindings, the ViewModel derive, commands, key bindings.',
  },
  {
    title: 'Your own styles',
    text: 'Selectors, setters, resources, pseudo-classes. Restyle on hot reload.',
  },
];
