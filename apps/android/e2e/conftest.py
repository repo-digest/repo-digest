import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))

import device as d  # noqa: E402
import fake_github  # noqa: E402

ANIMATION_SCALES = ("window_animation_scale", "transition_animation_scale", "animator_duration_scale")


def pytest_addoption(parser):
    parser.addoption(
        "--animated", action="store_true",
        help="run only the tests marked `animated`, with the emulator's animations on (the rest run with them off)",
    )


def pytest_configure(config):
    config.addinivalue_line("markers", "animated: needs animations on; runs only with --animated")


def pytest_collection_modifyitems(config, items):
    animated = config.getoption("--animated")
    keep = [i for i in items if (i.get_closest_marker("animated") is not None) == animated]
    if len(keep) != len(items):
        config.hook.pytest_deselected(items=[i for i in items if i not in keep])
        items[:] = keep


@pytest.fixture(scope="session", autouse=True)
def animations(request):
    """Animations off for the run (about a quarter faster: no waiting for transitions to settle), restored after.

    The app checks the animator scale once at start, so the `animated` tests cover what it does with them on.
    """
    try:
        d.require_emulator()
        d.require_own_avd()
    except RuntimeError as e:
        pytest.exit(str(e), returncode=4)
    before = {k: d.adb("shell", "settings", "get", "global", k).strip() for k in ANIMATION_SCALES}
    scale = "1" if request.config.getoption("--animated") else "0"
    for k in ANIMATION_SCALES:
        d.adb("shell", "settings", "put", "global", k, scale)
    yield
    for k, v in before.items():
        if v == "null":
            d.adb("shell", "settings", "delete", "global", k)
        else:
            d.adb("shell", "settings", "put", "global", k, v)


@pytest.fixture(scope="session")
def server():
    gh, srv = fake_github.serve(d.PORT)
    yield gh
    srv.shutdown()


@pytest.fixture
def gh(server):
    server.reset({})
    yield server
