/** The hero demo's data and timing, apart from the island so tests can read them. */

export type Device = 'desktop' | 'phone' | 'tablet' | 'web';
export type Field = 'spacing' | 'content' | 'classes';
export type Values = Record<Field, string>;

/** The device the demo starts on, and comes back to at the end of each pass. */
export const START_DEVICE: Device = 'desktop';
export const START: Values = { spacing: '8', content: 'Sign in', classes: 'primary' };
export const DEVICES: Device[] = ['desktop', 'phone', 'tablet', 'web'];
export const DEVICE_LABEL: Record<Device, string> = {
  desktop: 'Desktop',
  phone: 'Phone',
  tablet: 'Tablet',
  web: 'Web',
};

export type Step =
  | { kind: 'type'; field: Field; to: string }
  | { kind: 'device'; to: Device }
  | { kind: 'wait'; ms: number };

// One loop of the demo: edit, watch the window follow, move to the next device.
export const SCRIPT: Step[] = [
  { kind: 'wait', ms: 1400 },
  { kind: 'type', field: 'content', to: 'Log in' },
  { kind: 'wait', ms: 1100 },
  { kind: 'device', to: 'phone' },
  { kind: 'wait', ms: 2000 },
  { kind: 'type', field: 'classes', to: 'accent' },
  { kind: 'wait', ms: 1100 },
  { kind: 'device', to: 'tablet' },
  { kind: 'wait', ms: 2000 },
  { kind: 'type', field: 'spacing', to: '16' },
  { kind: 'wait', ms: 1100 },
  { kind: 'device', to: 'web' },
  { kind: 'wait', ms: 2000 },
  { kind: 'type', field: 'content', to: 'Continue' },
  { kind: 'wait', ms: 1100 },
  { kind: 'device', to: 'desktop' },
  { kind: 'wait', ms: 2000 },
  { kind: 'type', field: 'content', to: 'Sign in' },
  { kind: 'type', field: 'classes', to: 'primary' },
  { kind: 'type', field: 'spacing', to: '8' },
];

/** Time per character deleted, and per character typed. */
export const DELETE_MS = 55;
export const TYPE_MS = 95;
/** After an edit: the caret stays this long, then the field rests this long. */
export const HOLD_MS = 400;
export const REST_MS = 300;

/**
 * How long one pass of the script takes to switch to `device`, counted from the switch to
 * `from` (by default from the start of the pass, on desktop). The e2e timeouts follow the
 * script through this.
 */
export function msUntilDevice(device: Device, from: Device = START_DEVICE): number {
  const current: Values = { ...START };
  let counting = from === START_DEVICE;
  if (counting && device === START_DEVICE) return 0;
  let ms = 0;
  for (const step of SCRIPT) {
    if (step.kind === 'device') {
      if (counting && step.to === device) return ms;
      if (step.to === from) counting = true;
    }
    if (step.kind === 'wait' && counting) ms += step.ms;
    if (step.kind === 'type') {
      if (counting) {
        ms += current[step.field].length * DELETE_MS + step.to.length * TYPE_MS + HOLD_MS + REST_MS;
      }
      current[step.field] = step.to;
    }
  }
  throw new Error(`the hero script never switches from ${from} to ${device}`);
}
