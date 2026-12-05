import { describe, expect, it } from 'vitest';
import { DEVICES, SCRIPT, START, msUntilDevice, type Device, type Values } from '../../src/components/landing/hero-script';

describe('the hero script', () => {
  it('lists web among the devices', () => {
    expect(DEVICES).toEqual(['desktop', 'phone', 'tablet', 'web']);
  });

  it('visits every device in one pass', () => {
    const seen = new Set<Device>(['desktop']);
    for (const step of SCRIPT) if (step.kind === 'device') seen.add(step.to);
    expect([...seen].sort()).toEqual([...DEVICES].sort());
  });

  it('ends a pass on desktop with the values it started from, so the loop joins up', () => {
    let device: Device = 'desktop';
    const values: Values = { ...START };
    for (const step of SCRIPT) {
      if (step.kind === 'device') device = step.to;
      if (step.kind === 'type') values[step.field] = step.to;
    }
    expect(device).toBe('desktop');
    expect(values).toEqual(START);
  });
});

describe('msUntilDevice', () => {
  it('is 0 for desktop, where the loop starts', () => {
    expect(msUntilDevice('desktop')).toBe(0);
  });

  it('adds up the waits and the typing before the switch to web', () => {
    // Each edit: deleting at 55 ms a character, typing at 95, then 400 + 300 ms.
    const edit = (from: string, to: string) => from.length * 55 + to.length * 95 + 400 + 300;
    const expected =
      1400 +
      edit('Sign in', 'Log in') +
      1100 + // phone
      2000 +
      edit('primary', 'accent') +
      1100 + // tablet
      2000 +
      edit('8', '16') +
      1100; // web
    expect(msUntilDevice('web')).toBe(expected);
    expect(expected).toBe(12955);
  });

  it('counts from another device when given one', () => {
    const edit = (from: string, to: string) => from.length * 55 + to.length * 95 + 400 + 300;
    expect(msUntilDevice('desktop', 'web')).toBe(2000 + edit('Log in', 'Continue') + 1100);
  });
});
