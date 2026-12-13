// FR-023: view and edit the chosen tags after setup.
import { TagEditor, useActiveTags } from '../components/TagEditor';

export function Tags() {
  const count = useActiveTags().length;
  return (
    <div className="setup">
      <h1>Your tags</h1>
      <p>
        Cards are picked from repos matching these.{' '}
        {count === 0 ? 'Add at least one.' : `${count} selected.`} Changes apply
        to the next digest.
      </p>
      <TagEditor />
    </div>
  );
}
