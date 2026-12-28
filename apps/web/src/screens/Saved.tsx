// T040 + FR-021a–c: saved repos by stars (reviewed ones last) with their daily trend, a reviewed mark,
// and a JSON export of the picked repos for evaluation in a chat. Rows edit inline (T043, SavedItem),
// and the chat's verdicts paste back in (FR-021d, PasteVerdicts). A repo can also be added by its URL (FR-021e)
// and assessed without leaving the app (FR-021f). A search narrows the list, and actions show only when they can be
// used: a bar for the picked repos, and the rest in an opened card (FR-021j-k).
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  evaluationExport,
  lastRunOf,
  matchesSearch,
  repoReportPath,
  starTrend,
  STATUS_LABELS,
  STATUSES,
  type SavedEntry,
  type StarTrend,
  type Status,
} from '@repo-digest/domain';
import { AddRepo } from '../components/AddRepo';
import {
  AssessedVerdicts,
  AssessmentLine,
  dataRepoUrl,
  StartAssessment,
  useAssessment,
} from '../components/Assessment';
import { SearchIcon, SkipIcon } from '../components/Icons';
import { Menu } from '../components/Menu';
import { PasteVerdicts } from '../components/PasteVerdicts';
import { SavedItem } from '../components/SavedItem';
import {
  removeSavedRepo,
  setReviewed,
  undoRemoveSavedRepo,
} from '../data/actions';
import { nowIso, useAppState } from '../data/store';
import { lines } from '../receptionist/lines';
import { say } from '../receptionist/store';
import { plural } from '../plural';

/** The sheet open under the header, if any. */
type Panel = 'add' | 'paste' | 'assess' | 'assessment';

interface Notice {
  text: string;
  undo?: () => void;
}

interface Row {
  /** With `repo.isArchived` overlaid from meta/repo-status.json, so the badge and export agree. */
  entry: SavedEntry;
  trend: StarTrend;
  reviewed: boolean;
  unavailable: boolean;
}

const isStatus = (v: string | null): v is Status =>
  STATUSES.includes(v as Status);

/** How long a message stays. One with Undo stays longer. */
const NOTICE_MS = 5000;
const UNDO_MS = 12_000;

/** What just happened, on a slip above the tabs. */
function NoticeSlip({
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

export function Saved() {
  const saved = useAppState((s) => s.saved.saved);
  const stars = useAppState((s) => s.stars);
  const repoStatus = useAppState((s) => s.repoStatus);
  const tags = useAppState((s) => s.profile.tags);
  // FR-021: the status filter lives in the URL, so it survives a reload and the back button.
  const [params, setParams] = useSearchParams();
  const raw = params.get('status');
  const filter = isStatus(raw) ? raw : null;
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [notice, setNotice] = useState<Notice | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const assessing = useAppState((s) => s.assessing);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);
  const assessments = useAppState((s) => s.assessments);
  const latest = useAssessment();
  const greeted = useRef(false);

  const all: Row[] = Object.values(saved)
    .filter((entry) => !entry.removed.value)
    .map((entry) => {
      const key = String(entry.repo.id);
      const status = repoStatus?.repos[key];
      return {
        entry: status
          ? { ...entry, repo: { ...entry.repo, isArchived: status.isArchived } }
          : entry,
        trend: starTrend(stars?.repos[key]?.history, entry.repo.stars),
        reviewed: entry.reviewed?.value ?? false,
        unavailable: status?.unavailable ?? false,
      };
    })
    // Reviewed repos sink to the bottom; each group is by stars, highest first.
    .sort(
      (a, b) =>
        Number(a.reviewed) - Number(b.reviewed) ||
        b.trend.stars - a.trend.stars ||
        a.entry.repo.nameWithOwner.localeCompare(b.entry.repo.nameWithOwner),
    );
  const found = all.filter((r) => matchesSearch(r.entry, search));
  const rows = filter
    ? found.filter((r) => r.entry.status.value === filter)
    : found;
  // Picks outlive the search and the filter, so that repos from several searches can be picked together.
  const picked = all.filter((r) => selected.has(r.entry.repo.id));
  const hidden = picked.filter((r) => !rows.includes(r)).length;
  const toReview = rows.filter((r) => !r.reviewed);

  const unreviewed = all.filter((r) => !r.reviewed).length;
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    say(lines.saved(all.length, unreviewed));
  }, [all.length, unreviewed]);

  const toggle = (id: number) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
    setNotice(null);
  };
  const setFilter = (next: Status | null) => {
    setParams(next ? { status: next } : {}, { replace: true });
    setNotice(null);
  };
  const pick = (more: Row[]) => {
    setSelected(new Set([...selected, ...more.map((r) => r.entry.repo.id)]));
    setNotice(null);
  };

  const copy = async () => {
    const interests = Object.entries(tags)
      .filter(([, t]) => !t.removed.value)
      .map(([name]) => name);
    const json = JSON.stringify(
      evaluationExport(picked, interests, nowIso()),
      null,
      2,
    );
    try {
      await navigator.clipboard.writeText(json);
      setNotice({
        text: `Copied ${plural(picked.length, 'repo')} as JSON.`,
      });
    } catch {
      setNotice({
        text: 'Could not copy. Allow clipboard access and try again.',
      });
    }
  };
  const remove = ({ repo }: SavedEntry) => {
    const removed = removeSavedRepo(repo.id);
    if (!removed) return;
    const next = new Set(selected);
    next.delete(repo.id);
    setSelected(next);
    setNotice({
      text: `Removed ${repo.nameWithOwner}.`,
      undo: () => {
        undoRemoveSavedRepo(repo.id, removed.previous);
        setNotice({ text: `Restored ${repo.nameWithOwner}.` });
      },
    });
  };
  const markReviewed = () => {
    setReviewed(
      picked.map((r) => r.entry.repo.id),
      true,
    );
    setNotice({
      text: `Marked ${plural(picked.length, 'repo')} as reviewed.`,
    });
    setSelected(new Set());
  };

  const openPanel = (next: Panel) => {
    setPanel(next);
    setNotice(null);
  };
  /** Close the open panel, and say what it did. */
  const closePanel = (text: string | null) => {
    setPanel(null);
    if (text) setNotice({ text });
  };

  const more = [
    ...(all.length > 0
      ? [{ text: 'Paste verdicts', onClick: () => openPanel('paste') }]
      : []),
    ...(latest
      ? [{ text: 'Last assessment', onClick: () => openPanel('assessment') }]
      : []),
  ];

  const top = (
    <>
      <header className="screen-header saved-header">
        <div>
          <span className="eyebrow">Treasure ledger</span>
          <h1>Saved</h1>
        </div>
        <button
          type="button"
          className="btn wood"
          onClick={() => openPanel('add')}
        >
          Add repo
        </button>
        <Menu label="More actions" items={more} />
      </header>
      {panel === 'add' && (
        <AddRepo
          onClose={(added) => {
            closePanel(added && `Added ${added}.`);
            // So the new repo is in view whatever the search and the filter were.
            if (added) {
              setParams({}, { replace: true });
              setSearch('');
            }
          }}
        />
      )}
      {panel === 'paste' && (
        <PasteVerdicts
          onClose={(applied) =>
            closePanel(
              applied === null
                ? null
                : `Applied ${plural(applied, 'verdict')}.`,
            )
          }
        />
      )}
      {panel === 'assess' && (
        <StartAssessment
          repos={picked.map((r) => r.entry.repo.nameWithOwner)}
          gone={picked
            .filter((r) => r.unavailable)
            .map((r) => r.entry.repo.nameWithOwner)}
          onClose={(started) => {
            closePanel(null);
            if (started) setSelected(new Set());
          }}
        />
      )}
      {panel === 'assessment' && <AssessedVerdicts onClose={closePanel} />}
    </>
  );

  /** Fixed above the tabs: the last message, and the bar for the picked repos. */
  const dock = (
    <div className="saved-dock">
      <NoticeSlip notice={notice} onGone={() => setNotice(null)} />
      {picked.length > 0 && (
        <div
          className="pick-bar"
          role="region"
          aria-label="Actions for the picked repos"
        >
          <button
            type="button"
            className="icon-btn"
            aria-label="Clear selection"
            onClick={() => setSelected(new Set())}
          >
            <SkipIcon />
          </button>
          <span className="pick-count" aria-live="polite">
            {picked.length} picked
            {hidden > 0 && <small> {hidden} not shown</small>}
          </span>
          <button
            type="button"
            className="btn wood"
            disabled={picked.every((r) => r.reviewed)}
            onClick={markReviewed}
          >
            Mark reviewed
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!!assessing}
            onClick={() => openPanel('assess')}
          >
            Assess
          </button>
          <Menu
            up
            label="More for the picked repos"
            items={[
              { text: 'Select all shown', onClick: () => pick(rows) },
              { text: 'Copy JSON', onClick: () => void copy() },
            ]}
          />
        </div>
      )}
    </div>
  );

  if (all.length === 0)
    return (
      <>
        {top}
        <AssessmentLine onOpen={() => openPanel('assessment')}>
          {null}
        </AssessmentLine>
        <p className="empty">
          Nothing saved yet. Swipe right on a card to save it, or add a repo by
          its URL.
        </p>
        {dock}
      </>
    );

  return (
    <>
      {top}
      <div className="saved-search">
        <SearchIcon />
        <input
          type="text"
          role="searchbox"
          aria-label="Search saved repos"
          placeholder="Search name, description or note"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setSearch('');
            if (e.key === 'Enter') e.currentTarget.blur(); // puts the phone's keyboard away
          }}
        />
        {search && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Clear search"
            onClick={() => setSearch('')}
          >
            <SkipIcon />
          </button>
        )}
      </div>
      <div className="status-filter" role="group" aria-label="Filter by status">
        {[null, ...STATUSES].map((s) => {
          const n = s
            ? found.filter((r) => r.entry.status.value === s).length
            : found.length;
          return (
            <button
              key={s ?? 'all'}
              type="button"
              className="filter-ribbon"
              aria-pressed={filter === s}
              onClick={() => setFilter(s)}
            >
              {s ? STATUS_LABELS[s] : 'All'}{' '}
              <span className="filter-count">{n}</span>
            </button>
          );
        })}
      </div>
      <AssessmentLine onOpen={() => openPanel('assessment')}>
        <div className="saved-line">
          {toReview.length > 0 ? (
            <>
              <span>{toReview.length} unreviewed</span>
              <button
                type="button"
                className="link-btn"
                onClick={() => pick(toReview)}
              >
                Select unreviewed
              </button>
            </>
          ) : (
            rows.length > 0 && <span>All reviewed</span>
          )}
        </div>
      </AssessmentLine>
      {rows.length === 0 && (
        <p className="empty filtered">
          {search.trim()
            ? `No saved repo matches "${search.trim()}"${filter ? ` in ${STATUS_LABELS[filter]}` : ''}.`
            : `No repos are marked ${filter ? STATUS_LABELS[filter].toLowerCase() : ''}.`}
        </p>
      )}
      <ul className="saved-list">
        {rows.map(({ entry, trend, reviewed, unavailable }) => {
          const { id, nameWithOwner } = entry.repo;
          const run = lastRunOf(assessments, nameWithOwner);
          return (
            <SavedItem
              key={entry.repo.id}
              entry={entry}
              trend={trend}
              reviewed={reviewed}
              unavailable={unavailable}
              selected={selected.has(entry.repo.id)}
              onToggleSelect={() => toggle(entry.repo.id)}
              open={openId === id}
              reportUrl={
                run && dataRepoUrl(repoReportPath(run.id, nameWithOwner))
              }
              onToggleOpen={() => setOpenId(openId === id ? null : id)}
              onRemove={() => remove(entry)}
            />
          );
        })}
      </ul>
      {dock}
    </>
  );
}
