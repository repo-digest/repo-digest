// FR-023: view and edit the chosen tags after setup.
import { useEffect, useRef } from 'react';
import { TagEditor, useActiveTags } from '../components/TagEditor';
import { lines } from '../receptionist/lines';
import { LIVE2D_CREDIT } from '../receptionist/live2d';
import { retryLive2D, say, useReceptionist } from '../receptionist/store';

export function Tags() {
  const count = useActiveTags().length;
  const { avatar, live2d } = useReceptionist();
  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    say(lines.tags(count));
  }, [count]);
  return (
    <div className="setup tags-screen">
      <div className="screen-header">
        <span className="eyebrow">Guild charter</span>
        <h1>Your tags</h1>
      </div>
      <p>
        Cards are picked from repos matching these.{' '}
        {count === 0 ? 'Add at least one.' : `${count} selected.`} Changes apply
        to the next digest.
      </p>
      <TagEditor />
      {avatar === 'live2d' ? (
        <p className="credit">Receptionist: Niziiro Mao. {LIVE2D_CREDIT}</p>
      ) : live2d.kind === 'downloading' ? (
        <p className="credit" role="status">
          Mao is on her way: {live2d.done} of {live2d.total} files.
        </p>
      ) : live2d.kind === 'failed' ? (
        <p className="credit" role="status">
          Mao couldn't come in. {live2d.reason}{' '}
          <button type="button" className="link-btn" onClick={retryLive2D}>
            Try again
          </button>
        </p>
      ) : null}
      <p className="version">Version {__APP_VERSION__}</p>
    </div>
  );
}
