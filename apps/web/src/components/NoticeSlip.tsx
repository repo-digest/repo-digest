// What just happened, on a slip above the tabs.
import { useEffect, useRef } from 'react';

export interface Notice {
  text: string;
  undo?: () => void;
}

/** How long a message stays. One with Undo stays longer. */
const NOTICE_MS = 5000;
const UNDO_MS = 12_000;

export function NoticeSlip({
  notice,
  onGone,
}: {
  notice: Notice | null;
  onGone: () => void;
}) {
  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  });
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(
      () => gone.current(),
      notice.undo ? UNDO_MS : NOTICE_MS,
    );
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <p className="saved-notice" aria-live="polite">
      {notice && <span>{notice.text}</span>}
      {notice?.undo && (
        <>
          {' '}
          <button type="button" className="link-btn" onClick={notice.undo}>
            Undo
          </button>
        </>
      )}
    </p>
  );
}
