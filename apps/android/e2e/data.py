"""Builders for data repo files, shaped exactly like the pipeline writes them."""
from __future__ import annotations

import json
from pathlib import Path


def stable(value) -> str:
    """The TypeScript stableStringify: sorted keys, 2-space indent, trailing newline (ids are JSON keys)."""
    def order(keys):
        idx = sorted((k for k in keys if k.isdigit() and (k == "0" or k[0] != "0")), key=int)
        return idx + sorted(k for k in keys if k not in idx)

    def walk(v):
        if isinstance(v, dict):
            return {k: walk(v[k]) for k in order(v.keys())}
        if isinstance(v, list):
            return [walk(x) for x in v]
        return v
    return json.dumps(walk(value), indent=2, ensure_ascii=False) + "\n"


def repo(id: int, name: str, stars: int = 1200, topics=("react",), language="TypeScript", description: str | None = None):
    return {
        "id": id, "nodeId": f"R_{id}", "nameWithOwner": name,
        "description": description if description is not None else f"{name.split('/')[1].title()} does useful things.",
        "primaryLanguage": language, "topics": list(topics), "dependencies": [], "isArchived": False, "stars": stars,
    }


def card(id: int, name: str, tags=("react",), gain: int | None = 420, wildcard=False, **kw):
    r = repo(id, name, **kw)
    return {
        "repo": r, "summary": r["description"],
        "sightings": [{"source": "github-trending", "signal": {"kind": "rank", "value": id % 25 + 1}}],
        "gain": None if gain is None else {"value": gain, "basisDays": 7},
        "matchedTags": list(tags), "isWildcard": wildcard, "score": 1.5,
    }


def digest(date: str, cards, extra=None, failed=()):
    d = {"version": 1, "date": date, "generatedAt": f"{date}T00:00:00.000Z", "cards": cards, "failedSources": list(failed)}
    if extra is not None:
        d["extraCards"] = extra
    return stable(d)


def profile(*tags: str):
    at = "2026-12-01T00:00:00.000Z"
    return stable({"version": 1, "tags": {t: {"base": {"value": 1, "setAt": at}, "removed": {"value": False, "updatedAt": at}} for t in tags}})


def saved(*repos, reviewed=()):
    at = "2026-12-10T00:00:00.000Z"
    out = {}
    for r in repos:
        e = {"repo": r, "savedAt": at, "origin": "digest", "note": {"value": "", "updatedAt": at},
             "status": {"value": "to-try", "updatedAt": at}, "removed": {"value": False, "updatedAt": at}}
        if r["id"] in reviewed:
            e["reviewed"] = {"value": True, "updatedAt": at}
        out[str(r["id"])] = e
    return stable({"version": 1, "saved": out})


def stars(**histories):
    """stars(r101=[("2026-12-14", 900), ("2026-12-15", 1000)])"""
    return stable({"version": 1, "repos": {k[1:]: {"nodeId": f"R_{k[1:]}", "history": [{"date": d, "stars": s} for d, s in h]} for k, h in histories.items()}})


def assessment(id: str, verdicts, rules="work", handoff="/tool-adoption-verification for these repos", at="2026-12-15T01:05:00.000Z"):
    """One run of assessments/runs.json; verdicts are (name, verdict, reason)."""
    return {"id": id, "finishedAt": at, "rules": rules, "handoff": handoff,
            "verdicts": [{"name": n, "commit": "c1", "verdict": v, "reason": r} for n, v, r in verdicts]}


def lesson(n: int, text: str, *sources, use: str = "Hooks", effort: str = "low"):
    """One lesson of assessments/lessons.json; sources are (runId, repo, evidence)."""
    return {"id": f"L{n}", "text": text, "use": use, "effort": effort,
            "sources": [{"runId": r, "repo": repo, "commit": f"c{r}", "evidence": e, "detail": f"docs/{r}.md:12"} for r, repo, e in sources]}


def lessons(*items):
    return stable({"version": 1, "nextId": len(items) + 1, "lessons": list(items)})


def reading_job(since: str):
    """The jobs of a run in which Claude has been reading the repos since that time."""
    return [{"name": "assess", "status": "in_progress", "conclusion": None, "started_at": since, "completed_at": None,
             "steps": [{"name": "Assess", "status": "in_progress", "started_at": since}]}]


def assessments(*runs):
    return stable({"version": 1, "runs": list(runs)})


DAY = "2026-12-15"
CARDS = [
    card(101, "acme/rocket", gain=3400),
    card(102, "acme/drill", gain=150),
    card(103, "wild/card", tags=(), gain=900, wildcard=True, topics=("rust",), language="Rust"),
]
EXTRA = [card(200 + i, f"more/extra{i}", gain=100 - i) for i in range(1, 4)] + [card(300, "far/away", tags=(), gain=10, topics=("go",))]


# The licensed Live2D model (never committed): the local copy the data repo's live2d/mao/ mirrors.
LIVE2D_MODEL = Path(__file__).resolve().parents[1] / "live2d-assets" / "mao"
LIVE2D_SDK = Path(__file__).resolve().parents[1] / "live2d-sdk" / "Core" / "android" / "Live2DCubismCore.aar"


def live2d_files() -> dict[str, bytes]:
    """Mao's files keyed by their data-repo path, as the app downloads them."""
    return {f"live2d/mao/{p.relative_to(LIVE2D_MODEL).as_posix()}": p.read_bytes() for p in LIVE2D_MODEL.rglob("*") if p.is_file()}
