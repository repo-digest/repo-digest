// FR-023: view and edit the chosen tags after setup.
import { useEffect, useRef } from 'react';
import { TagEditor, useActiveTags } from '../components/TagEditor';
import { lines } from '../receptionist/lines';
import { LIVE2D_CREDIT } from '../receptionist/live2d';
import { say, useReceptionist } from '../receptionist/store';

export function Tags() {
  const count = useActiveTags().length;
  const { avatar } = useReceptionist();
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
      {avatar === 'live2d' && (
        <p className="credit">Receptionist: Niziiro Mao. {LIVE2D_CREDIT}</p>
      )}
    </div>
  );
}
