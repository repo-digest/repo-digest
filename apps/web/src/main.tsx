// T018: app shell. Hash routing so GitHub Pages deep links work without a 404 fallback.
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import {
  createHashRouter,
  Navigate,
  NavLink,
  Outlet,
  RouterProvider,
} from 'react-router';
import {
  BannerIcon,
  ChestIcon,
  CrestIcon,
  NotesIcon,
  ScrollIcon,
} from './components/Icons';
import { UpdateBar } from './components/UpdateBar';
import { hydrate, useAppState } from './data/store';
import { startUpdates } from './data/updates';
import { lines } from './receptionist/lines';
import { Receptionist } from './receptionist/Receptionist';
import { say, useReceptionist } from './receptionist/store';
import { startSyncTriggers } from './data/sync';
import { Lessons } from './screens/Lessons';
import { NotYet } from './screens/NotYet';
import { Saved } from './screens/Saved';
import { Setup } from './screens/Setup';
import { Tags } from './screens/Tags';
import { Today } from './screens/Today';
import '@fontsource-variable/cinzel/wght.css';
import '@fontsource-variable/crimson-pro/wght.css';
import '@fontsource-variable/crimson-pro/wght-italic.css';
import './styles.css';

function Layout() {
  const syncStatus = useAppState((s) => s.syncStatus);
  const { minimized } = useReceptionist();
  useEffect(() => {
    if (syncStatus === 'offline' || syncStatus === 'error')
      say(lines.sync(syncStatus));
  }, [syncStatus]);
  return (
    <div className={`app${minimized ? '' : ' with-mira'}`}>
      <header className="guild-sign">
        <span className="guild-mark">
          <CrestIcon />
        </span>
        <span className="guild-name">
          Repo Digest
          <span className="guild-sub">Adventurers&apos; Guild</span>
        </span>
        <span className={`sync ${syncStatus}`} aria-live="polite">
          {syncStatus === 'syncing'
            ? 'Syncing…'
            : syncStatus === 'offline'
              ? 'Offline'
              : syncStatus === 'error'
                ? 'Sync failed'
                : ''}
        </span>
      </header>
      <main>
        <Outlet />
      </main>
      <nav className="tabs">
        <NavLink to="/" end>
          <ScrollIcon />
          Today
        </NavLink>
        <NavLink to="/saved">
          <ChestIcon />
          Saved
        </NavLink>
        <NavLink to="/lessons">
          <NotesIcon />
          Lessons
        </NavLink>
        <NavLink to="/tags">
          <BannerIcon />
          Tags
        </NavLink>
      </nav>
      <Receptionist placement="tabs" />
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
      { path: '/lessons', element: <Lessons /> },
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
    <UpdateBar />
    <App />
  </StrictMode>,
);
startUpdates();
void hydrate().then(startSyncTriggers);
