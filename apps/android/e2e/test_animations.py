"""The main flows with the emulator's animations on, as on a real phone; the rest of the suite runs with them off.

Opt-in, since it is slower and changes the emulator's animation settings for the run:
    ... python -m pytest e2e --animated
"""
from __future__ import annotations

import pytest

import device as d
from flows import enter_token, saved_ids, seed, swipe_card, sync

pytestmark = pytest.mark.animated

GREETING = "^Good morning(, adventurer! 3 quests are posted|! Fresh postings, 3 of them).*S-rank"


def test_setup_board_and_receptionist_with_animations(gh):
    seed(gh)
    d.fresh_start()
    enter_token()
    d.find("Remove react", timeout=15)
    d.tap("^Done$")
    d.find("(?i)quest board", timeout=15)

    # She types her line out, then it fades once there has been time to read it.
    d.find(GREETING, timeout=10)
    d.absent(GREETING, timeout=15)
    d.find("Talk to the receptionist")

    swipe_card("right")
    d.find("^acme/drill$")
    d.find("^2 left$")
    d.tap("^Skip$")
    d.find("^1 left$")
    d.tap("^Undo skip$")
    d.find("^acme/drill$")
    d.find("^2 left$")

    d.tap("^Saved$")
    d.tap("^acme/rocket$")
    d.find("Status of acme/rocket")
    d.tap("^Today$")
    d.find("^acme/drill$")

    d.tap("Tuck the receptionist away")
    d.absent("Guild receptionist")
    d.tap("Call the receptionist back")
    d.find("Talk to the receptionist")

    sync(gh)
    assert list(saved_ids(gh)) == ["101"]
