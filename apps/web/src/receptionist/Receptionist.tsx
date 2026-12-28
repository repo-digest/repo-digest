// The receptionist's dock: she stands behind the counter with her speech bubble. She's the Live2D model
// when its licensed files are present locally, otherwise the drawn one (Mira). A line types out while her
// mouth moves, then the bubble fades after a reading pause so it never sits on top of the page for long.
// Tapping her brings the line back (or, while it's showing, gets a reaction); she can be tucked away.
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { lines } from './lines';
import { useAppState } from '../data/store';
import { supportsLive2D } from './live2d';
import { clearLive2DAssets, ensureLive2DAssets } from './live2d-assets';
import { Live2DPortrait } from './Live2DPortrait';
import { Mira } from './Mira';
import {
  getReceptionist,
  say,
  setAvatar,
  setLive2DStatus,
  setMinimized,
  useReceptionist,
} from './store';
import './receptionist.css';

const TYPE_MS = 24;
/** Characters per mouth movement while talking. */
const SYLLABLE = 3;
/** How long a finished line stays up: a base pause plus reading time per character. */
const readMs = (text: string) => 3000 + text.length * 45;

export function Receptionist({ placement }: { placement: 'tabs' | 'bottom' }) {
  const { line, minimized, avatar, live2dAttempt } = useReceptionist();
  const loaded = useAppState((s) => s.loaded);
  const token = useAppState((s) => s.token);
  const reduced = useReducedMotion() ?? false;
  const [typed, setTyped] = useState({ id: line.id, count: 0 });
  /** The line whose bubble has faded; a new line (or a tap) shows the bubble again. */
  const [fadedId, setFadedId] = useState<number | null>(null);
  const length = line.text.length;
  const shown = reduced ? length : typed.id === line.id ? typed.count : 0;
  const done = shown >= length;
  const bubbleUp = fadedId !== line.id;
  const dock = useRef<HTMLElement>(null);

  // Publish her real height, speech bubble included (a long line stands taller than she does), so
  // screens can reserve room to scroll their content clear of her.
  useEffect(() => {
    const el = dock.current;
    if (!el) return;
    const root = document.documentElement.style;
    const observer = new ResizeObserver(() =>
      root.setProperty('--dock-h', `${el.offsetHeight}px`),
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.removeProperty('--dock-h');
    };
  }, []);

  useEffect(() => {
    if (reduced) return;
    const timer = setInterval(() => {
      setTyped((t) => {
        const count = t.id === line.id ? t.count : 0;
        if (count >= length) {
          clearInterval(timer);
          return t;
        }
        return { id: line.id, count: count + 1 };
      });
    }, TYPE_MS);
    return () => clearInterval(timer);
  }, [line.id, length, reduced]);

  useEffect(() => {
    if (!done || !bubbleUp || minimized) return;
    const timer = setTimeout(() => setFadedId(line.id), readMs(line.text));
    return () => clearTimeout(timer);
  }, [done, bubbleUp, minimized, line.id, line.text]);

  // Live2D if its files can be had, else the SVG: once the saved state (and so the token) has loaded,
  // again when a token arrives, and on a retry (which downloads afresh).
  useEffect(() => {
    if (!loaded || getReceptionist().avatar === 'live2d') return;
    if (!supportsLive2D())
      return setAvatar('svg', {
        kind: 'failed',
        reason: "This browser can't run her (it has no WebGL 2).",
      });
    let cancelled = false;
    void (async () => {
      if (live2dAttempt > 0) await clearLive2DAssets();
      const failure = await ensureLive2DAssets(token, (done, total) => {
        if (!cancelled) setLive2DStatus({ kind: 'downloading', done, total });
      });
      if (cancelled) return;
      if (failure === null) setAvatar('live2d', { kind: 'ready' });
      else setAvatar('svg', { kind: 'failed', reason: failure });
    })();
    return () => {
      cancelled = true;
    };
  }, [loaded, token, live2dAttempt]);

  const talking = !done && Math.floor(shown / SYLLABLE) % 2 === 0;
  // Nobody is named until it's known who is on duty, so Mira never flashes up before Mao.
  const name = { live2d: 'Mao', svg: 'Mira', checking: '' }[avatar];

  return (
    <aside
      ref={dock}
      className={`receptionist at-${placement} avatar-${avatar}${minimized ? ' minimized' : ''}`}
      aria-label="Guild receptionist"
    >
      <p className="visually-hidden" aria-live="polite">
        {minimized ? '' : line.text}
      </p>
      <button
        type="button"
        className="mira-portrait"
        aria-label={
          minimized ? 'Call the receptionist back' : 'Talk to the receptionist'
        }
        data-mood={line.mood}
        onClick={() => {
          if (minimized) setMinimized(false);
          else if (!bubbleUp) setFadedId(null);
          else say(lines.poke());
        }}
      >
        {avatar === 'live2d' ? (
          <Live2DPortrait
            mood={line.mood}
            lineId={line.id}
            talking={!done}
            reducedMotion={reduced}
            onFail={(error) =>
              setAvatar('svg', {
                kind: 'failed',
                reason: `She couldn't be drawn: ${error instanceof Error ? error.message : String(error)}`,
              })
            }
          />
        ) : avatar === 'svg' ? (
          <span key={line.id} className="mira-bounce">
            <Mira mood={line.mood} talking={talking} />
          </span>
        ) : null}
      </button>
      {!minimized && (
        <div
          className={`mira-bubble${bubbleUp ? '' : ' faded'}`}
          aria-hidden="true"
          onClick={() => setTyped({ id: line.id, count: length })}
        >
          <p className="mira-name">
            {name} <span>Guild receptionist</span>
          </p>
          <p className="mira-text">
            {line.text.slice(0, shown)}
            <span className="mira-unsaid">{line.text.slice(shown)}</span>
          </p>
        </div>
      )}
      {!minimized && (
        <button
          type="button"
          className="mira-hide"
          aria-label="Tuck the receptionist away"
          onClick={() => setMinimized(true)}
        >
          <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false">
            <path
              d="M3 4.5 6 7.5 9 4.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}
    </aside>
  );
}
