"""End-to-end scenarios on the emulator, driven through the real UI like a user would, against a fake GitHub.

Run: ANDROID_SERIAL=emulator-5556 uv run --no-project --with pytest --with uiautomator2 python -m pytest e2e -q -p no:cacheprovider
"""
from __future__ import annotations

import base64
import re

import pytest

import data
import device as d
import fake_github
from flows import enter_token, saved_ids, seed, set_up, swipe_card, sync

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


def test_setup_on_a_new_device_brings_the_users_tags(gh):
    seed(gh)
    d.fresh_start()
    enter_token()
    d.find("Your interests", timeout=15)
    d.find("Remove react", timeout=15)  # the tags this user already has arrive from the data repo
    d.tap("^Done$")
    d.find("(?i)quest board", timeout=15)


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


def open_card(name: str) -> None:
    """Open a repo's card, whose actions are hidden until then. Only one is open at a time."""
    d.scroll_to_top()
    d.scroll_to(f"^{name}$")
    d.tap(f"^{name}$")
    d.scroll_to(f"^Open {name} on GitHub$")


def menu(label: str, item: str) -> None:
    d.tap(f"^{label}$")
    d.tap(f"^{item}$")


def test_saved_list_order_trend_badges_and_filter(gh):
    saved_seed(gh)
    set_up(gh)
    d.tap("^Saved$")
    names = [n.text for n in d.nodes() if n.text in ("acme/rocket", "acme/drill", "acme/old")]
    assert names[:2] == ["acme/drill", "acme/rocket"], names  # by stars, reviewed last
    d.find("^Archived$")
    d.find("Down 10 stars per day")
    d.shot("saved")
    d.scroll_to("Up 100 stars per day")
    d.find("^★ 1,100$")
    d.scroll_to_top()
    d.tap("^To try$")
    d.find("^acme/rocket$")
    open_card("acme/rocket")
    d.tap("Status of acme/rocket")
    d.tap_at(*d.matches("^Using$")[-1].center)  # the picker's, not the filter behind it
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
    open_card("acme/rocket")
    d.tap("Add note on acme/rocket")
    d.type_text("great for launches")
    d.hide_keyboard()
    d.tap("^Save note$")
    d.find("Note on acme/rocket: great for launches")
    d.tap("Reviewed acme/rocket")
    open_card("acme/drill")
    d.tap("Remove acme/drill")
    d.find("Removed acme/drill.")
    d.absent("^acme/drill$")
    d.tap("^Undo$")
    d.find("Restored acme/drill.")
    d.find("^acme/drill$")
    d.tap("Remove acme/drill")  # its card is still open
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
    d.find("^2 picked$")
    d.absent("(?i)guild receptionist|Talk to the receptionist")  # the bar takes her place
    menu("More for the picked repos", "Copy JSON")
    d.find("Copied 2 repos as JSON.")
    # Android shows what was copied for about 5 s, over the bottom left of the screen.
    d.wait_for(lambda: "ClipboardOverlay" not in d.adb("shell", "dumpsys", "window", "windows"), timeout=20, what="Android's clipboard preview to go")
    d.tap("^Mark reviewed$")
    d.find("Marked 2 repos as reviewed.")
    d.find("^All reviewed$")
    d.absent("^Assess$")
    d.find("Talk to the receptionist")
    sync(gh)
    assert all(v.get("reviewed", {}).get("value") for v in saved_ids(gh).values())


def test_search_narrows_the_list_and_picks_outlive_it(gh):
    saved_seed(gh)
    set_up(gh)
    d.tap("^Saved$")
    d.tap("^Search saved repos$")
    d.type_text("ROCKET")
    d.find("^acme/rocket$")
    d.absent("^acme/drill$")
    d.hide_keyboard()
    d.tap("^Select acme/rocket$")
    d.tap("^Clear search$")
    d.tap("^Search saved repos$")
    d.type_text("drill")
    d.absent("^acme/rocket$")
    d.hide_keyboard()
    d.find("^1 picked, 1 not shown$")
    menu("More for the picked repos", "Select all shown")
    d.find("^2 picked$|^2 picked, 1 not shown$")
    d.shot("saved-search")
    d.tap("^Clear search$")
    d.find("^2 picked$")
    d.tap("^Search saved repos$")
    d.type_text("nothing")
    d.find('^No saved repo matches "nothing".$')
    d.hide_keyboard()
    d.tap("^Clear selection$")
    d.absent("picked")


def test_paste_verdicts_from_clipboard(gh):
    saved_seed(gh)
    set_up(gh)
    d.tap("^Saved$")
    reply = "Summary first.\n\n| name | verdict | reason |\n|---|---|---|\n| acme/rocket | **Adopt** | Solid |\n| acme/drill | Skip | Stale |\n| nobody/else | Watch | Not saved |\n"
    d.debug(clip=base64.b64encode(reply.encode()).decode())
    menu("More actions", "Paste verdicts")
    d.tap("^Paste from clipboard$")
    d.hide_keyboard()
    d.find("Not in your saved list: nobody/else")
    d.shot("paste-verdicts")
    d.tap("^Apply 2 verdicts$")
    d.find("Applied 2 verdicts.")
    open_card("acme/rocket")
    d.find("Note on acme/rocket: Verdict: Adopt - Solid")
    sync(gh)
    s = saved_ids(gh)
    assert s["102"]["status"]["value"] == "dropped" and s["102"]["reviewed"]["value"] is True
    assert s["101"]["status"]["value"] == "to-try"


RUNS = "assessments/runs.json"


def start_assessment(gh) -> str:
    """Pick the two unreviewed repos and assess them by personal rules. Returns the run id."""
    # By hand, because "Select unreviewed" gives its line to the verdicts that wait.
    d.tap("^Select acme/drill$")
    d.tap("^Select acme/rocket$")
    d.tap("^Assess$")
    d.tap("^Personal rules$")
    d.tap("^Assess 2 repos$")
    d.find("^Assessing 2 repos")
    return str(7000 + len(gh.inputs))


def test_assess_then_apply_the_verdicts(gh):
    saved_seed(gh)
    set_up(gh)
    d.tap("^Saved$")
    # An edit that has not synced yet must reach the data repo before the workflow reads it.
    open_card("acme/rocket")
    d.tap("Add note on acme/rocket")
    d.type_text("mine")
    d.hide_keyboard()
    d.tap("^Save note$")
    d.scroll_to_top()
    run = start_assessment(gh)
    assert gh.dispatches == ["assess.yml"]
    assert gh.inputs[0]["rules"] == "personal"
    assert set(gh.inputs[0]["repos"].split(" ")) == {"acme/rocket", "acme/drill"}
    assert saved_ids(gh)["101"]["note"]["value"] == "mine"
    d.shot("assess-running")
    d.tap("^Select acme/drill$")
    assert not d.find("^Assess$").enabled
    sync(gh)
    d.find("^Assessing 2 repos")

    gh.write(RUNS, data.assessments(data.assessment(run, [("acme/rocket", "Trial", "Solid"), ("acme/drill", "Skip", "Stale")], rules="personal")))
    gh.conclusions[run] = "success"
    # Found by the app's own check, with no sync from outside.
    d.find("^2 verdicts ready$", timeout=40)
    d.tap("^Look at them$")
    d.find("^Assessed 15 Dec 2026 by your personal rules")
    d.find("^Full assessment of acme/drill$")
    d.find("^Stale$")
    d.shot("assess-verdicts")
    d.tap("^Later$")
    d.tap("^Look at them$")
    d.tap("^Apply 2 verdicts$")
    d.find("Applied 2 verdicts.")
    d.absent("verdicts ready$")
    sync(gh)
    s = saved_ids(gh)
    assert s["101"]["note"]["value"] == "Verdict: Trial - Solid\nmine" and s["101"]["status"]["value"] == "to-try"
    assert s["102"]["status"]["value"] == "dropped" and s["102"]["reviewed"]["value"] is True

    # The report and the prompt stay available, and the rules are remembered.
    menu("More actions", "Last assessment")
    d.find("^Whole report$")
    d.absent("^Discard$")
    d.tap("^Verification prompt$")
    d.wait_for(lambda: "ChooserActivity" in d.top_activity(), what="the share sheet")
    d.back()
    d.tap("^Close$")
    open_card("acme/drill")
    d.find("^Full assessment of acme/drill$")
    d.tap("^Assess$")  # the repo picked during the run is still selected
    d.find("^Your work rules are left out.$")


def test_progress_and_a_notification_when_the_app_is_left(gh):
    saved_seed(gh)
    set_up(gh, notifications=False)
    d.tap("^Saved$")
    d.tap("^Select unreviewed$")
    d.tap("^Assess$")
    d.tap("^Assess 2 repos$")
    d.tap("^Allow$")  # Android's own question, the first time
    d.find("^Waiting for GitHub to start.$")
    gh.jobs["7001"] = data.reading_job("2026-12-15T01:00:00Z")
    d.find("^Claude is reading the code. About 3 min left.$", timeout=20)  # the app asks by itself
    d.shot("assess-progress")

    d.home()
    shown = d.wait_for(lambda: re.search(r"Assessing 2 repos \| Claude is reading the code.* \| (\d+)", d.notifications()), timeout=25, what="the progress notification")
    assert 14 <= int(shown[1]) < 60
    d.adb("shell", "cmd", "statusbar", "expand-notifications")
    d.find("^Assessing 2 repos$")
    d.shot("assess-notification")
    d.adb("shell", "cmd", "statusbar", "collapse")
    asked = len(gh.log)
    gh.write(RUNS, data.assessments(data.assessment("7001", [("acme/rocket", "Trial", "Solid"), ("acme/drill", "Skip", "Stale")])))
    gh.conclusions["7001"] = "success"
    # Found while the app is in the background.
    d.wait_for(lambda: "2 verdicts ready | acme/rocket: Trial" in d.notifications(), timeout=30, what="the result notification")
    assert "/actions/runs/7001" in "".join(gh.log[asked:])
    assert "Assessing" not in d.notifications()
    d.open_notification("^2 verdicts ready$")
    d.find("^Assessed 15 Dec 2026 by your work rules")
    d.find("^Solid$")
    d.wait_for(lambda: not d.notifications(), what="the notification to go")


def test_a_failed_assessment_notifies_and_one_on_screen_does_not(gh):
    saved_seed(gh)
    older = data.assessment("1", [("acme/drill", "Trial", "Old request")], at="2026-12-14T00:00:00.000Z")
    gh.write(RUNS, data.assessments(older))
    set_up(gh)
    d.tap("^Saved$")
    d.find("^1 verdict ready$")
    d.tap("^Look at them$")
    d.find("^Old request$")
    d.tap("^Later$")
    run = start_assessment(gh)
    d.home()
    gh.conclusions[run] = "failure"
    d.wait_for(lambda: "The assessment failed" in d.notifications(), timeout=30, what="the failure notification")
    d.open_notification("^The assessment failed$")
    d.find("^Open the run$")
    d.absent("^Old request$")  # not the verdicts that still wait from an earlier run
    d.tap("^Dismiss$")
    run = start_assessment(gh)
    gh.write(RUNS, data.assessments(older, data.assessment(run, [("acme/rocket", "Trial", "Solid")])))
    d.find("^1 verdict ready$", timeout=20)
    d.wait_for(lambda: not d.notifications(), what="the progress notification to go")


def test_a_failed_assessment_says_so(gh):
    saved_seed(gh)
    set_up(gh)
    d.tap("^Saved$")
    run = start_assessment(gh)
    gh.conclusions[run] = "failure"
    sync(gh)
    d.find("^The assessment failed.")
    d.find("^Open the run$")
    d.shot("assess-failed")
    d.tap("^Dismiss$")
    d.absent("^The assessment failed.")

    # Run again on GitHub, it succeeds: its verdicts replace the message.
    run = start_assessment(gh)
    gh.conclusions[run] = "failure"
    sync(gh)
    d.find("^The assessment failed.")
    gh.write(RUNS, data.assessments(data.assessment("1", []), data.assessment(run, [("acme/rocket", "Adopt", "Fine")])))
    sync(gh)
    d.find("^1 verdict ready$")
    d.absent("^The assessment failed.")

    # Deleted on GitHub before the app saw its end: the app does not wait forever, and still syncs.
    run = start_assessment(gh)
    gh.conclusions[run] = "deleted"
    sync(gh)
    d.find("^The assessment failed.")
    d.tap("^Dismiss$")

    gh.workflows.remove("assess.yml")
    d.tap("^Select acme/drill$")
    d.tap("^Select acme/rocket$")
    d.tap("^Assess$")
    d.tap("^Assess 2 repos$")
    d.find("^The data repo has no assess.yml workflow yet.$")
    d.absent("^Assessing")


def test_a_run_that_finishes_meanwhile_does_not_replace_the_open_verdicts(gh):
    saved_seed(gh)
    older = data.assessment("1", [("acme/drill", "Trial", "Being read")], at="2026-12-14T00:00:00.000Z")
    gh.write(RUNS, data.assessments(older))
    set_up(gh)
    d.tap("^Saved$")
    d.find("^1 verdict ready$")
    d.tap("^Look at them$")
    d.find("^Being read$")
    gh.write(RUNS, data.assessments(older, data.assessment("2", [("acme/rocket", "Skip", "Not seen yet")])))
    sync(gh)
    d.absent("^Not seen yet$")
    d.tap("^Apply 1 verdict$")
    d.find("^1 verdict ready$")
    d.tap("^Look at them$")  # only now the newer run
    d.find("^Not seen yet$")
    sync(gh)
    s = saved_ids(gh)
    assert s["102"]["note"]["value"] == "Verdict: Trial - Being read" and s["101"]["status"]["value"] == "to-try"


def test_discarded_verdicts_change_nothing(gh):
    saved_seed(gh)
    gh.write(RUNS, data.assessments(
        data.assessment("1", [("acme/rocket", "Skip", "Old view"), ("acme/drill", "Skip", "Stale")], at="2026-12-14T00:00:00.000Z"),
        data.assessment("2", [("acme/rocket", "Adopt", "New view")]),
    ))
    set_up(gh)
    d.tap("^Saved$")
    d.find("^1 verdict ready$")
    d.tap("^Look at them$")
    d.find("^New view$")  # the newest run comes first
    d.absent("^Stale$")
    d.tap("^Discard$")
    d.find("Discarded 1 verdict.")
    d.tap("^Look at them$")  # the older run still waits
    d.find("^Stale$")
    d.absent("^Old view$")  # the later run judged that repo again
    d.tap("^Discard$")
    d.absent("verdicts? ready$")
    sync(gh)
    assert saved_ids(gh)["101"]["note"]["value"] == "" and saved_ids(gh)["101"]["status"]["value"] == "to-try"


def test_share_to_and_from_the_chat(gh):
    saved_seed(gh)
    set_up(gh)
    d.tap("^Saved$")
    d.tap("^Select unreviewed$")
    menu("More for the picked repos", "Share JSON")
    d.wait_for(lambda: "ChooserActivity" in d.top_activity(), what="the share sheet")
    d.absent("^Apply verdicts$")  # the app does not offer itself
    d.shot("share-json")
    d.back()
    d.tap("^Today$")
    d.share_text("My picks:\n\n| acme/rocket | Adopt | It's solid |\n| acme/drill | Skip | Stale |")
    d.find("^It's solid$|It's solid")
    d.shot("shared-verdicts")
    d.tap("^Apply 2 verdicts$")
    d.find("Applied 2 verdicts.")
    # The next reply replaces the first, also when the app was not running.
    d.adb("shell", "am", "force-stop", d.PKG)
    d.share_text("| acme/rocket | Watch | Changed |")
    d.tap("^Apply 1 verdict$", timeout=15)
    sync(gh)
    assert saved_ids(gh)["101"]["note"]["value"] == "Verdict: Watch - Changed"


LESSONS = data.lessons(
    data.lesson(1, "Keep the error text", ("1", "acme/rocket", "claimed")),
    data.lesson(2, "Judge a tool by its total cost", ("1", "acme/rocket", "observed"), ("2", "acme/drill", "measured")),
    data.lesson(3, "Pin every version", ("2", "acme/drill", "observed")),
)


def test_verify_lessons_and_paste_the_results(gh):
    saved_seed(gh)
    gh.write("assessments/lessons.json", LESSONS)
    set_up(gh)
    d.tap("^Lessons$")
    d.find("^Judge a tool by its total cost$")
    for name in ("acme/web", "acme/app"):
        d.tap("^Project$")
        d.tap("^Add a project")
        d.tap("^Project name$")
        d.type_text(name)
        d.hide_keyboard()
        d.tap("^Add project$")
        d.find("^To verify$")
    d.tap("^Project$")
    d.find("^acme/web$")  # the second project does not replace the first
    d.shot("lessons-projects-menu")
    d.tap("^acme/web$")
    d.tap("^Project$")
    d.tap("^Remove acme/web$")
    d.find("^Not tried$")
    d.tap("^Project$")
    d.absent("acme/web")
    d.tap("^acme/app$")
    d.find("^To verify$")
    d.tap("^Select them$")
    d.tap("^Select L1$")
    d.find("^2 picked$")
    d.shot("lessons")
    d.tap("^Share prompt$")
    d.wait_for(lambda: "ChooserActivity" in d.top_activity(), what="the share sheet")
    d.back()
    d.tap("^Copy prompt$")
    d.find("Copied a prompt for 2 lessons. Paste it into Claude Code in app.")

    # The reply comes back through the share sheet, and opens on this tab from any other.
    d.tap("^Saved$")
    d.share_text(
        "Done.\n\n| lesson | project | result | reason |\n|---|---|---|---|\n| L2 | acme/app | Proven | Cost fell 12% |\n"
        "| L3 | Everywhere | Already do this | `~/.claude/hooks/pre_commit.sh` |\n| L9 | acme/app | Proven | Other |",
    )
    d.find("Not in your lessons: L9")
    d.shot("lessons-results")
    d.tap("^Apply 2 results$")
    d.find("Applied 2 results.")
    d.tap("^Judge a tool by its total cost$")
    d.find("^Cost fell 12%$")
    own = "^Result of L2 in acme/app$"
    d.scroll_to(own)
    d.tap(own)
    d.tap_at(*d.matches("^Proven$")[-1].center)  # the open menu comes last; the same result again keeps its reason
    d.find("^Cost fell 12%$")
    d.tap(own)
    d.tap_at(*d.matches("^Rejected$")[-1].center)
    # The other projects see only the result that holds everywhere.
    d.scroll_to_top()
    d.tap("^Project$")
    d.tap("^All projects$")
    d.find("^Mixed results$")
    d.shot("lessons-all-projects")
    sync(gh)
    results = gh.json("state/lesson-results.json")
    assert {name: p["value"] for name, p in results["projects"].items()} == {"acme/app": True, "acme/web": False}
    outcomes = results["outcomes"]
    assert outcomes["L2"]["acme/app"]["value"] == {"result": "rejected", "reason": ""}
    assert outcomes["L3"]["*"]["value"] == {"result": "already", "reason": "~/.claude/hooks/pre_commit.sh"}
    assert "L1" not in outcomes


def test_add_a_repo_by_url(gh):
    seed(gh)
    # One repo that is nowhere in the digest, and one that is on today's board.
    gh.repos = {"new/find": data.repo(501, "new/find", stars=777, topics=("cli",)), "acme/rocket": data.repo(101, "acme/rocket")}
    set_up(gh)
    d.tap("^Saved$")
    d.find("Nothing saved yet.")
    d.tap("^Add repo$")
    assert not d.find("^Add to saved$").enabled
    d.tap("^GitHub URL$")
    d.type_text("https://gitlab.com/new/find")
    d.find("That isn't a link to a GitHub repo.")
    d.hide_keyboard()
    assert not d.find("^Add to saved$").enabled

    def paste(url: str) -> None:
        d.debug(clip=base64.b64encode(url.encode()).decode())
        d.tap("^Paste from clipboard$")

    paste("https://github.com/new/missing")
    d.tap("^Add to saved$")
    d.find("No public repo at new/missing.")
    d.shot("add-repo-missing")
    paste("https://github.com/New/Find/blob/main/README.md?plain=1#usage")
    d.absent("No public repo at")
    d.tap("^Add to saved$")
    d.find("Added new/find.")
    d.find("^new/find$")
    d.find("^★ 777$")
    d.absent("^GitHub URL$")
    d.absent("Your ledger is empty")
    d.shot("add-repo-added")

    d.tap("^Add repo$")
    paste("new/find")
    d.tap("^Add to saved$")
    d.find("new/find is already saved.")
    paste("git@github.com:acme/rocket.git")
    d.tap("^Add to saved$")
    d.find("Added acme/rocket.")
    d.tap("^Today$")
    d.find("^2 left$")  # saved by hand, so its card is off the board
    d.absent("^acme/rocket$")

    sync(gh)
    s = saved_ids(gh)
    assert set(s) == {"101", "501"}
    assert s["501"]["origin"] == "manual" and s["501"]["status"]["value"] == "to-try"
    assert s["501"]["repo"] == gh.repos["new/find"]
    swipes = gh.json("state/swipes.json")["swipes"]
    assert swipes["501"]["action"] == "save" and swipes["501"]["matchedTags"] == []


def test_a_cancelled_repo_lookup_stays_silent(gh):
    saved_seed(gh)
    gh.slow = {"/repos/new/missing": 8}
    set_up(gh)
    d.tap("^Saved$")
    d.tap("^Add repo$")
    d.debug(clip=base64.b64encode(b"new/missing").decode())
    d.tap("^Paste from clipboard$")
    d.tap("^Add to saved$")
    d.find("^Looking")
    d.tap("^Cancel$")
    d.tap("^Add repo$")
    d.find("^GitHub URL$")
    # The cancelled lookup's 404 arrives while the panel is open again: it must not show there.
    assert d.matches("No public repo at", timeout=10) == []


def test_add_a_repo_offline_says_so_and_keeps_the_text(gh):
    saved_seed(gh)
    set_up(gh)
    d.tap("^Saved$")
    d.tap("^Add repo$")
    d.tap("^GitHub URL$")
    d.type_text("github.com/new/find")
    d.hide_keyboard()
    gh.down = True
    d.tap("^Add to saved$")
    d.find("GitHub said no \\(HTTP 503\\). Try again.")
    gh.down = False
    try:
        d.set_online(False)
        d.tap("^Add to saved$")
        d.find("Could not reach GitHub. Check your connection.", timeout=20)
    finally:
        d.set_online(True)
    d.find("^github.com/new/find$")
    d.tap("^Cancel$")
    d.absent("^GitHub URL$")
    assert set(saved_ids(gh)) == {"101", "102", "103"}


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
    open_card("acme/rocket")
    d.tap("Status of acme/rocket")
    d.tap_at(*d.matches("^Tried$")[-1].center)  # the picker's, not the filter behind it
    # Meanwhile another device writes a newer note on the same repo.
    other = gh.json("state/saved.json")
    other["saved"]["101"]["note"] = {"value": "from laptop", "updatedAt": "2026-12-16T00:00:00.000Z"}
    gh.write("state/saved.json", data.stable(other))
    sync(gh)
    s = saved_ids(gh)["101"]
    assert s["status"]["value"] == "tried" and s["note"]["value"] == "from laptop"
    d.find("Note on acme/rocket: from laptop")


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
    d.assert_painted("mao", d.find("Talk to the receptionist").bounds)
    d.tap("Tuck the receptionist away")
    d.tap("Call the receptionist back")
    d.find("^Mao, guild receptionist:")
