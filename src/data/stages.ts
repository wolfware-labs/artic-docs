/** A roadmap stage groups numbered milestones and supplies their section copy. */
export type Stage = {
  /** Stable HTML anchor for this section. */
  id: 'mvp' | 'feature-complete' | 'stable';
  /** Visible stage heading. */
  name: string;
  /** Numeric M-codes in display order. */
  codes: number[];
  /** Optional note below a stage heading. */
  description?: string;
  /** A featured stage displays its goal, platforms, and highlights above the milestone track. */
  feature?: {
    goal: string;
    platforms: string;
    highlights: { title: string; text: string }[];
  };
};

/** The stage order and milestone assignments used for live and offline roadmaps. */
export const stages: Stage[] = [
  {
    id: 'mvp',
    name: 'MVP',
    codes: [0, 1, 2, 3, 4],
    feature: {
      goal: 'Build and style a real desktop app in XAML and Rust.',
      platforms: 'Windows, macOS and Linux.',
      highlights: [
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
      ],
    },
  },
  { id: 'feature-complete', name: 'Feature complete', codes: [5, 6, 7, 9, 10] },
  {
    id: 'stable',
    name: '1.0',
    codes: [8],
    description: 'The public API will freeze at 1.0. The freeze has no tracking milestone yet.',
  },
];
