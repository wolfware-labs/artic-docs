/**
 * What each milestone brings, keyed by GitHub milestone number. The number is the
 * milestone's identity: the M-codes were renumbered, the GitHub numbers were not.
 */
export const milestoneNotes: Record<number, string> = {
  1: 'Signals, the element tree, the type registry, the XAML parser.',
  2: 'A window on Windows, macOS and Linux that draws compiled XAML.',
  3: 'The runtime loader and hot reload. Grid, DockPanel, WrapPanel, UniformGrid, Canvas, and Image.',
  4: 'Input, focus, Button, TextBox, templates, bindings and commands.',
  5: 'Selectors, setters, resources and the Application object.',
  6: 'Lists with virtualization, ComboBox, TabControl, Slider, CheckBox, converters.',
  7: 'iOS and Android: touch, gestures, soft keyboard, safe areas, page navigation.',
  8: 'Screen readers everywhere, cargo artic new and inspect, RTL, multi-window, sample apps.',
  9: 'Completion, diagnostics and go-to-definition for .xaml, in VS Code and other editors.',
  10: 'A default light and dark theme for every control, transitions, shadows, screen-size classes.',
  11: 'A browser host on WebGPU, with a WebGL2 fallback, text input, accessibility and hot reload.',
};
