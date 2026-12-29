// FR-021o: which project the lessons are shown for. A project is in the list when the user added it,
// or when it has a result.
import { useState } from 'react';
import { toProject } from '@repo-digest/domain';
import { editLessonProject, setLessonProject } from '../data/actions';
import { Sheet } from './Sheet';

// No project can have these names, because toProject takes the backtick out.
const ALL = '`all';
const ADD = '`add';
const REMOVE = '`remove';

export function ProjectSwitcher({
  project,
  projects,
  tried,
  onChange,
}: {
  project: string | null;
  projects: readonly string[];
  /** Those with a result, which stay in the list. */
  tried: readonly string[];
  onChange: () => void;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <label className="project-switch">
        Project
        <select
          value={project ?? ALL}
          onChange={(e) => {
            const { value } = e.target;
            if (value === ADD) return setAdding(true);
            if (value === REMOVE && project !== null)
              editLessonProject(project, false);
            else setLessonProject(value === ALL ? null : value);
            onChange();
          }}
        >
          <option value={ALL}>All projects</option>
          {projects.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
          <option value={ADD}>Add a project…</option>
          {project !== null && !tried.includes(project) && (
            <option value={REMOVE}>Remove {project}</option>
          )}
        </select>
      </label>
      {adding && (
        <AddProject
          known={projects}
          onClose={(name) => {
            setAdding(false);
            if (name === null) return;
            editLessonProject(name, true);
            onChange();
          }}
        />
      )}
    </>
  );
}

function AddProject({
  known,
  onClose,
}: {
  known: readonly string[];
  /** With the project to show, or null when the user cancelled. */
  onClose: (name: string | null) => void;
}) {
  const [text, setText] = useState('');
  const name = toProject(text, known);
  return (
    <Sheet title="Add a project" onClose={() => onClose(null)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name !== null) onClose(name);
        }}
      >
        <label className="verdicts-label">
          Its GitHub name, or its folder name if it is not on GitHub.
          <input
            type="text"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            value={text}
            placeholder="owner/name"
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className="verdicts-actions">
          <button type="button" className="btn" onClick={() => onClose(null)}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn primary"
            disabled={name === null}
          >
            Add project
          </button>
        </div>
      </form>
    </Sheet>
  );
}
