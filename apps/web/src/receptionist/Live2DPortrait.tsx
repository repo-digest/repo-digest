// Hosts the Live2D receptionist in the dock. The canvas is created per mount (not rendered by React), so
// a remount never shares a WebGL context with a model that's still being torn down.
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Mood } from './lines';
import { mountLive2D, type Live2DAvatar } from './live2d';

export function Live2DPortrait({
  mood,
  lineId,
  talking,
  reducedMotion,
  onFail,
}: {
  mood: Mood;
  lineId: number;
  talking: boolean;
  reducedMotion: boolean;
  onFail: (error: unknown) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<Live2DAvatar | null>(null);
  // The latest props, for the model to pick up once it has loaded.
  const latest = useRef({ mood, lineId, talking, onFail });
  useLayoutEffect(() => {
    latest.current = { mood, lineId, talking, onFail };
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'mira-canvas';
    host.appendChild(canvas);
    let cancelled = false;
    let avatar: Live2DAvatar | null = null;
    mountLive2D(canvas, { reducedMotion })
      .then((loaded) => {
        if (cancelled) return loaded.destroy();
        avatar = loaded;
        avatarRef.current = loaded;
        loaded.say(latest.current.mood, latest.current.lineId);
        loaded.setTalking(latest.current.talking);
        loaded.resize();
      })
      .catch((error: unknown) => {
        console.warn('Live2D receptionist failed to load', error);
        if (!cancelled) latest.current.onFail(error);
      });
    const onMove = (event: PointerEvent) =>
      avatar?.lookAt(event.clientX, event.clientY);
    if (!reducedMotion)
      window.addEventListener('pointermove', onMove, { passive: true });
    const resized = new ResizeObserver(() => avatar?.resize());
    resized.observe(host);
    return () => {
      cancelled = true;
      resized.disconnect();
      window.removeEventListener('pointermove', onMove);
      avatar?.destroy();
      avatarRef.current = null;
      canvas.remove();
    };
  }, [reducedMotion]);

  useEffect(() => {
    avatarRef.current?.say(mood, lineId);
  }, [mood, lineId]);
  useEffect(() => {
    avatarRef.current?.setTalking(talking);
  }, [talking]);

  return (
    <div
      ref={hostRef}
      className="mira-stage"
      role="img"
      aria-label="Mao, the guild receptionist"
    />
  );
}
