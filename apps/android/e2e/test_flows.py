"""End-to-end scenarios on the emulator, driven through the real UI like a user would, against a fake GitHub.

Run: ANDROID_SERIAL=emulator-5554 uv run --no-project --with pytest python -m pytest e2e -q -p no:cacheprovider
"""
from __future__ import annotations

import base64
import time

import pytest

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


def set_up(gh, lands_on: str = "(?i)quest board") -> None:
    """A device already set up: token entered, tags synced from the data repo."""
    d.fresh_start()
    enter_token()
    d.find("Your interests", timeout=15)
    d.find("Remove react", timeout=15)  # the tags this user already has arrive from the data repo
    d.tap("^Done$")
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


# ---------- Setup ----------

def test_setup_rejects_a_bad_token_then_picks_real_topics(gh):
    seed(gh, {"profile.json": None})
    d.fresh_start()
    d.find("Set up this device")
    enter_token("github_pat_wrong")
    d.find("That token was rejected. Check it and try again.")
    d.tap("^Token$")
    d.adb("shell", "input", "keyevent", "KEYCODE_MOVE_END")
    for _ in range(len("github_pat_wrong")):
        d.adb("shell", "input", "keyevent", "KEYCODE_DEL")
    enter_token(fake_github.BLIND_TOKEN)
    d.find("That token can't see repo-digest/repo-digest-data.")
    d.tap("^Token$")
    d.adb("shell", "input", "keyevent", "KEYCODE_MOVE_END")
    for _ in range(len(fake_github.BLIND_TOKEN)):
        d.adb("shell", "input", "keyevent", "KEYCODE_DEL")
    enter_token()

    d.find("Your interests")
    assert not d.find("^Done$").enabled
    d.tap("Search topics")
    d.type_text("rea")
    d.find("^react-native$")
    d.shot("setup-search")
    d.tap("^react$")
    d.hide_keyboard()
    chip = d.find("^react$")
    assert d.find("Remove react")
    d.tap("^Done$")
    d.find("(?i)today's quests", timeout=10)
    d.shot("today-first")
    d.wait_for(lambda: "react" in (gh.json("profile.json") or {}).get("tags", {}), what="profile pushed")
    assert chip


def test_wildcard_pattern_tag_and_unknown_tag_warning(gh):
    seed(gh, {"profile.json": data.profile("react", "reactt")})
    set_up(gh)
    d.tap("^Tags$")
    d.find("Unverified tag reactt")
    d.tap("Search topics")
    d.type_text("nest*")
    d.tap("^Add pattern nest\\*$")
    d.hide_keyboard()
    d.find("^nest\\*$")
    d.tap("Remove reactt")
    d.absent("reactt")
    sync(gh)
    tags = gh.json("profile.json")["tags"]
    assert tags["nest*"]["removed"]["value"] is False
    assert tags["reactt"]["removed"]["value"] is True


# ---------- Today ----------

def test_card_shows_what_it_is_and_why(gh):
    seed(gh, {f"digests/{data.DAY}.json": data.digest(data.DAY, data.CARDS, data.EXTRA, failed=["trendshift"])})
    set_up(gh)
    d.find("Trendshift unavailable today.")
    d.find("^3 left$")
    d.find("^acme/rocket$")
    d.find("^Rocket does useful things.$")
    d.find("^\\+3,400 stars / 7 d$")
    d.find("Rank S quest")
    d.find("^GitHub Trending$")
    d.find("^react$")
    d.shot("today-card")


def test_save_by_swipe_skip_by_button_undo_and_sync(gh):
    seed(gh)
    set_up(gh)
    swipe_card("right")
    d.find("^acme/drill$")
    d.find("^2 left$")
    d.tap("^Skip$")
    d.find("^1 left$")
    d.find("(?i)wildcard")
    d.find("Doesn't match your tags")
    d.tap("^Undo skip$")
    d.find("^acme/drill$")
    d.absent("^Undo skip$")
    d.tap("^Skip$")
    sync(gh)
    swipes = gh.json("state/swipes.json")["swipes"]
    assert swipes["101"]["action"] == "save" and swipes["101"]["matchedTags"] == ["react"]
    assert swipes["102"]["action"] == "skip" and swipes["102"]["gainAtSkip"] == 150
    assert list(saved_ids(gh)) == ["101"]
    assert saved_ids(gh)["101"]["status"]["value"] == "to-try"


def test_clear_board_then_more_batches(gh):
    seed(gh)
    set_up(gh)
    for _ in range(3):
        d.tap("^Skip$")
    d.find("All done for today.")
    d.shot("board-clear")
    d.tap("^Show 4 more$")
    d.find("^4 left$")
    d.find("^more/extra1$")
    for _ in range(4):
        d.tap("^Skip$")
    d.find("All done for today.")
    d.absent("^Show \\d+ more")


def test_yesterdays_digest_is_labelled_and_no_digest_says_so(gh):
    seed(gh, {f"digests/{data.DAY}.json": None, "digests/2026-12-14.json": data.digest("2026-12-14", data.CARDS)})
    set_up(gh)
    d.find("Quests from 2026-12-14")
    seed(gh, {f"digests/{data.DAY}.json": None})
    set_up(gh, lands_on="No digest yet.")


# ---------- Saved ----------

def saved_seed(gh):
    rocket = data.repo(101, "acme/rocket", stars=900)
    drill = data.repo(102, "acme/drill", stars=5000)
    old = data.repo(103, "acme/old", stars=99999)
    seed(gh, {
        "state/saved.json": data.saved(rocket, drill, old, reviewed=(103,)),
        "snapshots/stars.json": data.stars(r101=[("2026-12-14", 1000), ("2026-12-15", 1100)], r102=[("2026-12-14", 5000), ("2026-12-15", 4990)]),
        "meta/repo-status.json": data.stable({"version": 1, "repos": {"102": {"isArchived": True, "unavailable": False}}}),
    })


def test_saved_list_order_trend_badges_and_filter(gh):
    saved_seed(gh)
    set_up(gh)
    d.tap("^Saved$")
    names = [n.text for n in d.nodes() if n.text in ("acme/rocket", "acme/drill", "acme/old")]
    assert names[:2] == ["acme/drill", "acme/rocket"], names  # by stars, reviewed last
    d.find("^ARCHIVED$")
    d.find("Down 10 stars per day")
    d.shot("saved")
    d.scroll_to("Up 100 stars per day")
    d.find("^★ 1,100$")
    d.scroll_to_top()
    d.tap("^To try$")
    d.find("^acme/rocket$")
    d.scroll_to("Status of acme/rocket")
    d.tap("Status of acme/rocket")
    d.tap("^Using$")
    d.absent("^acme/rocket$")
    d.scroll_to_top()
    d.tap("^Using$")
    d.find("^acme/rocket$")
    sync(gh)
    assert saved_ids(gh)["101"]["status"]["value"] == "using"


def test_note_reviewed_remove_and_undo(gh):
    saved_seed(gh)
    set_up(gh)
    d.tap("^Saved$")
    d.scroll_to("Add note on acme/rocket")
    d.tap("Add note on acme/rocket")
    d.type_text("great for launches")
    d.hide_keyboard()
    d.tap("^Save note$")
    d.find("Note on acme/rocket: great for launches")
    d.tap("Reviewed acme/rocket")
    d.scroll_to_top()
    d.tap("Remove acme/drill")
    d.find("Removed acme/drill.")
    d.absent("^acme/drill$")
    d.tap("^Undo$")
    d.find("Restored acme/drill.")
    d.find("^acme/drill$")
    d.tap("Remove acme/drill")
    sync(gh)
    s = gh.json("state/saved.json")["saved"]
    assert s["101"]["note"]["value"] == "great for launches"
    assert s["101"]["reviewed"]["value"] is True
    assert s["102"]["removed"]["value"] is True
    assert gh.json("state/swipes.json")["swipes"]["102"]["action"] == "skip"


def test_select_unreviewed_copy_json_and_mark_reviewed(gh):
    saved_seed(gh)
    set_up(gh)
    d.tap("^Saved$")
    d.tap("^Select unreviewed$")
    d.find("^2 selected$")
    d.tap("^Copy JSON$")
    d.find("Copied 2 repos as JSON.")
    d.tap("^Mark reviewed$")
    d.find("Marked 2 repos as reviewed.")
    assert not d.find("^Select unreviewed$").enabled
    sync(gh)
    assert all(v.get("reviewed", {}).get("value") for v in saved_ids(gh).values())


def test_paste_verdicts_from_clipboard(gh):
    saved_seed(gh)
    set_up(gh)
    d.tap("^Saved$")
    reply = "Summary first.\n\n| name | verdict | reason |\n|---|---|---|\n| acme/rocket | **Adopt** | Solid |\n| acme/drill | Skip | Stale |\n| nobody/else | Watch | Not saved |\n"
    d.debug(clip=base64.b64encode(reply.encode()).decode())
    d.tap("^Paste verdicts$")
    d.tap("^Paste from clipboard$")
    d.hide_keyboard()
    d.find("Not in your saved list: nobody/else")
    d.shot("paste-verdicts")
    d.tap("^Apply 2 verdicts$")
    d.find("Applied 2 verdicts.")
    d.scroll_to("Note on acme/rocket: Verdict: Adopt - Solid")
    sync(gh)
    s = saved_ids(gh)
    assert s["102"]["status"]["value"] == "dropped" and s["102"]["reviewed"]["value"] is True
    assert s["101"]["status"]["value"] == "to-try"


# ---------- Sync ----------

def test_offline_swipes_are_kept_and_sync_when_back_online(gh):
    seed(gh)
    set_up(gh)
    try:
        d.set_online(False)
        d.tap("^Save$")
        d.find("^Offline$", timeout=15)
        d.launch()  # survives a restart while offline
        d.find("^2 left$")
    finally:
        d.set_online(True)
    d.wait_for(lambda: "101" in saved_ids(gh), timeout=30, what="offline save to sync")


def test_backgrounding_pushes_changes_without_waiting(gh):
    seed(gh)
    set_up(gh)
    d.tap("^Save$")
    d.home()
    d.wait_for(lambda: "101" in saved_ids(gh), timeout=20, what="sync on background")


def test_edits_from_two_devices_merge_per_field(gh):
    saved_seed(gh)
    set_up(gh)
    d.tap("^Saved$")
    d.scroll_to("Status of acme/rocket")
    d.tap("Status of acme/rocket")
    d.tap("^Tried$")
    # Meanwhile another device writes a newer note on the same repo.
    other = gh.json("state/saved.json")
    other["saved"]["101"]["note"] = {"value": "from laptop", "updatedAt": "2026-12-16T00:00:00.000Z"}
    gh.write("state/saved.json", data.stable(other))
    sync(gh)
    s = saved_ids(gh)["101"]
    assert s["status"]["value"] == "tried" and s["note"]["value"] == "from laptop"
    d.scroll_to("Note on acme/rocket: from laptop")


def test_revoked_token_returns_to_setup_and_keeps_changes(gh):
    seed(gh)
    set_up(gh)
    gh.revoked = True
    d.tap("^Save$")
    d.find("Access expired", timeout=20)
    d.find("Changes made meanwhile are kept")
    gh.revoked = False
    enter_token()
    d.find("(?i)quest board", timeout=15)  # tags are still here, so no tag step
    d.wait_for(lambda: "101" in saved_ids(gh), what="kept change to sync")


def test_unchanged_files_are_never_rewritten(gh):
    saved_seed(gh)
    set_up(gh)
    sync(gh)
    sync(gh)
    assert gh.commit_messages == [], gh.commit_messages


# ---------- Receptionist ----------

def test_receptionist_greets_reacts_and_tucks_away(gh):
    seed(gh)
    set_up(gh)
    # Which greeting is picked is seeded per day; any variant must count the board and tease the S-rank.
    d.find("^Good morning(, adventurer! 3 quests are posted|! Fresh postings, 3 of them).*S-rank")
    d.tap("^Save$")
    d.find("Filed in your treasure ledger|Good eye|Stamped and saved")
    d.tap("Tuck the receptionist away")
    d.absent("Guild receptionist")
    d.tap("Call the receptionist back")
    d.find("Talk to the receptionist")


@pytest.mark.skipif(not (data.LIVE2D_MODEL.is_dir() and data.LIVE2D_SDK.is_file()), reason="needs the licensed Live2D SDK and model")
def test_mao_is_downloaded_and_drawn(gh):
    seed(gh, data.live2d_files())
    set_up(gh)
    # Her name appears once the model is downloaded and the native renderer has loaded it.
    d.find("^Mao, guild receptionist:", timeout=60)
    shot = d.shot("mao")
    d.assert_painted(shot, d.find("Talk to the receptionist").bounds)
    d.tap("Tuck the receptionist away")
    d.tap("Call the receptionist back")
    d.find("^Mao, guild receptionist:")
