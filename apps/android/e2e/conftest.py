import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))

import fake_github  # noqa: E402


@pytest.fixture(scope="session")
def server():
    gh, srv = fake_github.serve()
    yield gh
    srv.shutdown()


@pytest.fixture
def gh(server):
    server.reset({})
    yield server
