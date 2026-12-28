import { useUpdateReady } from '../data/updates';

/** Shown when a new version is ready but reloading by itself could interrupt the user. */
export function UpdateBar() {
  const ready = useUpdateReady();
  return (
    <div aria-live="polite">
      {ready && (
        <p className="update-bar">
          A new version is ready.
          <button
            type="button"
            className="link-btn"
            onClick={() => location.reload()}
          >
            Update now
          </button>
        </p>
      )}
    </div>
  );
}
