"""Steps shared by the E2E scenarios: seeding the fake data repo, setting up the app, and acting on the board."""
from __future__ import annotations

import data
import device as d
import fake_github

TOKEN = fake_github.GOOD_TOKEN


def seed(gh, files: dict[str, str | None] | None = None) -> None:
    """Reset the data repo to a profile with tag react and today's digest, overridden by `files` (path -> JSON, None to delete)."""
    base: dict[str, str | None] = {
        "profile.json": data.profile("react"),
        f"digests/{data.DAY}.json": data.digest(data.DAY, data.CARDS, data.EXTRA),
    }
    base.update(files or {})
    gh.reset({k: v for k, v in base.items() if v is not None})


def enter_token(token: str = TOKEN) -> None:
    d.tap("^Token$")
    d.type_text(token)
    d.hide_keyboard()
    d.tap("^Continue$")


def set_up(gh, lands_on: str = "(?i)quest board", notifications: bool = True) -> None:
    """A device already set up: token stored and tags synced from the data repo.

    Skips the setup screens through a debug hook, which saves about 2 s a test; the setup tests drive them for real.
    """
    d.fresh_start(token=TOKEN, notifications=notifications)
    d.find(lands_on, timeout=15)


def sync(gh) -> None:
    d.debug(sync="now")


def swipe_card(direction: str) -> None:
    card = d.find("^Open on GitHub$")
    w, _ = d.screen_size()
    y = card.bounds[1] - 300
    if direction == "right":
        d.swipe(int(w * 0.2), y, int(w * 0.9), y, 200)
    else:
        d.swipe(int(w * 0.8), y, int(w * 0.1), y, 200)


def saved_ids(gh) -> dict[str, dict]:
    return {k: v for k, v in (gh.json("state/saved.json") or {"saved": {}})["saved"].items() if not v["removed"]["value"]}
