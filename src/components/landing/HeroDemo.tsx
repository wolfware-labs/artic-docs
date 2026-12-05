import { useEffect, useRef, useState, type CSSProperties } from 'react';
import './hero-demo.css';
import {
  DELETE_MS,
  DEVICE_LABEL,
  DEVICES,
  HOLD_MS,
  REST_MS,
  SCRIPT,
  START,
  START_DEVICE,
  TYPE_MS,
  type Device,
  type Field,
  type Values,
} from './hero-script';

export default function HeroDemo() {
  const [values, setValues] = useState<Values>(START);
  const [device, setDevice] = useState<Device>(START_DEVICE);
  const [editing, setEditing] = useState<Field | null>(null);
  const [pulse, setPulse] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let cancelled = false;
    let onScreen = true;
    const io = new IntersectionObserver(([e]) => (onScreen = e.isIntersecting));
    if (root.current) io.observe(root.current);

    // Waits `ms` of visible time: the clock stops while the hero is off screen or the tab is hidden.
    const sleep = async (ms: number) => {
      let left = ms;
      while (left > 0 && !cancelled) {
        const tick = Math.min(left, 50);
        await new Promise((r) => setTimeout(r, tick));
        if (onScreen && !document.hidden) left -= tick;
      }
    };

    const set = (field: Field, value: string) => {
      setValues((v) => ({ ...v, [field]: value }));
      setPulse((p) => p + 1);
    };

    const run = async () => {
      const current = { ...START };
      while (!cancelled) {
        for (const step of SCRIPT) {
          if (cancelled) return;
          if (step.kind === 'wait') await sleep(step.ms);
          if (step.kind === 'device') setDevice(step.to);
          if (step.kind === 'type') {
            setEditing(step.field);
            while (current[step.field].length > 0 && !cancelled) {
              current[step.field] = current[step.field].slice(0, -1);
              set(step.field, current[step.field]);
              await sleep(DELETE_MS);
            }
            for (const ch of step.to) {
              if (cancelled) return;
              current[step.field] += ch;
              set(step.field, current[step.field]);
              await sleep(TYPE_MS);
            }
            await sleep(HOLD_MS);
            setEditing(null);
            await sleep(REST_MS);
          }
        }
      }
    };
    run();

    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, []);

  const val = (field: Field) => (
    <span className={`s${editing === field ? ' hd-edit' : ''}`}>
      "{values[field]}
      {editing === field && <span className="hd-caret" />}"
    </span>
  );

  const gap = (Number(values.spacing) || 0) * 1.5;

  return (
    <div
      className="hd"
      data-device={device}
      ref={root}
      role="img"
      style={{ '--i': DEVICES.indexOf(device) } as CSSProperties}
      aria-label="A XAML sign-in view being edited, with the app window updating as it changes, shown on desktop, phone, tablet and the web."
    >
      <div className="hd-stage" aria-hidden="true">
        <div className="hd-device">
          <div className="hd-screen">
            {/* Keyed by device so the content fades back in after each change of frame. */}
            <div className="hd-app" key={device}>
              {device === 'web' ? (
                <div className="hd-titlebar hd-browser">
                  <i />
                  <i />
                  <i />
                  <span className="hd-address">localhost:8080</span>
                </div>
              ) : device === 'desktop' ? (
                <div className="hd-titlebar">
                  <i />
                  <i />
                  <i />
                  <span>hello</span>
                </div>
              ) : (
                <div className="hd-status">
                  <span>9:41</span>
                  <span className="hd-signal">
                    <b />
                    <b />
                    <b />
                  </span>
                </div>
              )}
              <div className="hd-ui" style={{ gap: `${gap}px` }}>
                <div className="hd-field">you@example.com</div>
                <div className={`hd-btn hd-${values.classes === 'accent' ? 'accent' : 'primary'}`}>
                  {values.content || ' '}
                </div>
              </div>
            </div>
            <span key={`r${pulse}`} className="hd-reload" />
            <span key={`g${device}`} className="hd-glare" />
          </div>
        </div>

        <pre className="hd-code">
          <span className="hd-file">main.xaml</span>
          <code>
            <span className="t">&lt;StackPanel</span> <span className="a">Spacing</span>={val('spacing')}
            {'\n            '}
            <span className="a">Margin</span>=<span className="s">"16"</span>
            <span className="t">&gt;</span>
            {'\n  '}
            <span className="t">&lt;TextBox</span> <span className="a">Text</span>=
            <span className="s">"{'{'}Binding Email{'}'}"</span>
            <span className="t">/&gt;</span>
            {'\n  '}
            <span className="t">&lt;Button</span> <span className="a">Classes</span>={val('classes')}
            {'\n          '}
            <span className="a">Content</span>={val('content')}
            {'\n          '}
            <span className="a">Command</span>=<span className="s">"{'{'}Binding SignIn{'}'}"</span>
            <span className="t">/&gt;</span>
            {'\n'}
            <span className="t">&lt;/StackPanel&gt;</span>
          </code>
        </pre>
      </div>

      <div className="hd-switch" aria-hidden="true">
        <span className="hd-thumb" />
        {DEVICES.map((d) => (
          <span key={d} className={d === device ? 'on' : undefined}>
            {DEVICE_LABEL[d]}
          </span>
        ))}
      </div>
    </div>
  );
}
