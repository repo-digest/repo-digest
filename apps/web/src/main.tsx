// T018: app shell. Hash routing so GitHub Pages deep links work without a 404 fallback.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  createHashRouter,
  Navigate,
  NavLink,
  Outlet,
  RouterProvider,
} from 'react-router';
import { hydrate, useAppState } from './data/store';
import { startSyncTriggers } from './data/sync';
import { NotYet } from './screens/NotYet';
import { Saved } from './screens/Saved';
import { Setup } from './screens/Setup';
import { Tags } from './screens/Tags';
import { Today } from './screens/Today';
import './styles.css';

function Layout() {
  const syncStatus = useAppState((s) => s.syncStatus);
  return (
    <div className="app">
      <main>
        <Outlet />
      </main>
      <nav className="tabs">
        <NavLink to="/" end>
          Today
        </NavLink>
        <NavLink to="/saved">Saved</NavLink>
        <NavLink to="/tags">Tags</NavLink>
        <span className={`sync ${syncStatus}`} aria-live="polite">
          {syncStatus === 'syncing'
            ? 'Syncing…'
            : syncStatus === 'offline'
              ? 'Offline'
              : syncStatus === 'error'
                ? 'Sync failed'
                : ''}
        </span>
      </nav>
    </div>
  );
}

/** Setup first: a token, then at least one tag. */
function RequireSetup() {
  const token = useAppState((s) => s.token);
  const hasTags = useAppState((s) =>
    Object.values(s.profile.tags).some((t) => !t.removed.value),
  );
  if (!token || !hasTags) return <Navigate to="/setup" replace />;
  return <Layout />;
}

const router = createHashRouter([
  { path: '/setup', element: <Setup /> },
  {
    element: <RequireSetup />,
    children: [
      { path: '/', element: <Today /> },
      { path: '/saved', element: <Saved /> },
      { path: '/tags', element: <Tags /> },
      { path: '/briefs', element: <NotYet name="Project briefs" /> },
      { path: '/settings', element: <NotYet name="Settings" /> },
    ],
  },
]);

function App() {
  const loaded = useAppState((s) => s.loaded);
  return loaded ? <RouterProvider router={router} /> : null;
}

const container = document.getElementById('root');
if (!container) throw new Error('#root missing from index.html');
createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
void hydrate().then(startSyncTriggers);
