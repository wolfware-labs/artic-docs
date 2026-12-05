/**
 * What each milestone brings, keyed by GitHub milestone number. The number is the
 * milestone's identity: the M-codes were renumbered, the GitHub numbers were not.
 */
export const milestoneNotes: Record<number, string> = {
  1: 'Signals, the element tree, the type registry, the XAML parser.',
  2: 'A window on Windows, macOS and Linux that draws compiled XAML.',
  3: 'The runtime loader and hot reload. Every v1 panel, and Image.',
  4: 'Input, focus, Button, TextBox, templates, bindings and commands.',
  5: 'Selectors, setters, resources and the Application object.',
  6: 'Lists with virtualization, ComboBox, TabControl, Slider, CheckBox, converters.',
  7: 'iOS and Android: touch, gestures, soft keyboard, safe areas, page navigation.',
  8: 'Screen readers everywhere, cargo artic new and inspect, RTL, multi-window, sample apps.',
  9: 'Completion, diagnostics and go-to-definition for .xaml, in VS Code and other editors.',
  10: 'A default light and dark theme for every control, transitions, shadows, screen-size classes.',
  11: 'A browser host on WebGPU, with a WebGL2 fallback, text input, accessibility and hot reload.',
};

/** The big card's words for the release it tracks; its figures come from the tracker. */
export type ReleaseCopy = {
  /** The first sentence of the section's lede. */
  lede: string;
  pill: string;
  title: string;
  subtitle: string;
  /** What the release gives you, as boxes in order. */
  highlights: { title: string; text: string }[];
};

/** The big card's copy, keyed by release. */
export const releaseCopy: Record<string, ReleaseCopy> = {
  '0.1': {
    lede: '0.1 is the first release you can build a styled desktop app with.',
    pill: 'MVP · desktop',
    title: 'Build and style a real desktop app in XAML and Rust.',
    subtitle: 'Windows, macOS and Linux.',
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
};

export type ReleaseNote = { name: string; text: string };

/**
 * The grid card of a release of several milestones once it has shipped, keyed by release.
 * Releases of one milestone use that milestone's note instead.
 */
export const releaseNotes: Record<string, ReleaseNote> = {
  '0.1': {
    name: 'MVP: build and style a desktop app',
    text: 'Foundations, first pixels, both XAML paths, interaction and styling, as one release.',
  },
};
