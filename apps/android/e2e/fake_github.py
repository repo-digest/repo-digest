"""A fake GitHub: the slice of the REST API the app uses, over an in-memory data repo.

The emulator reaches it at http://10.0.2.2:8787, its alias for the host's loopback. Tests seed files, read back what the
app committed, and inject failures through /_control endpoints or the FakeGitHub object directly.
"""
from __future__ import annotations

import hashlib
import json
import re
import threading
import time
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

GOOD_TOKEN = "github_pat_good"
BLIND_TOKEN = "github_pat_blind"  # valid, but can't see the data repo
REPO = "repo-digest/repo-digest-data"
TOPICS = {
    "react": "A JavaScript library for building user interfaces.",
    "react-native": "Build native apps with React.",
    "reactive-programming": "Programming with asynchronous data streams.",
    "kotlin": "A modern language for the JVM and Android.",
    "nestjs": "A progressive Node.js framework.",
    "typescript": "JavaScript with types.",
    "ai-agents": "Autonomous AI agents.",
}


def sha(data: bytes) -> str:
    return hashlib.sha1(data).hexdigest()


@dataclass
class FakeGitHub:
    files: dict[str, bytes] = field(default_factory=dict)
    head: str = "c0"
    commits: dict[str, dict[str, bytes]] = field(default_factory=dict)
    trees: dict[str, dict[str, bytes]] = field(default_factory=dict)
    repos: dict[str, dict] = field(default_factory=dict)  # public repos by lowercase owner/name, as data.repo() builds them
    slow: dict[str, float] = field(default_factory=dict)  # seconds before a request for this path is answered
    log: list[str] = field(default_factory=list)
    commit_messages: list[str] = field(default_factory=list)
    dispatches: list[str] = field(default_factory=list)
    inputs: list[dict[str, str]] = field(default_factory=list)  # of each dispatch that asked for its run id
    workflows: set[str] = field(default_factory=set)
    conclusions: dict[str, str] = field(default_factory=dict)  # run id -> how it ended; absent while it runs
    jobs: dict[str, list] = field(default_factory=dict)  # run id -> its jobs, as GitHub lists them
    revoked: bool = False
    down: bool = False
    lock: threading.Lock = field(default_factory=threading.Lock)

    def reset(self, files: dict[str, str | bytes]) -> None:
        with self.lock:
            self.files = {p: v.encode() if isinstance(v, str) else v for p, v in files.items()}
            self.head = "c0"
            self.commits = {"c0": dict(self.files)}
            self.trees = {}
            self.repos = {}
            self.slow = {}
            self.log.clear()
            self.commit_messages.clear()
            self.dispatches.clear()
            self.inputs.clear()
            self.workflows = {"digest.yml", "assess.yml"}
            self.conclusions = {}
            self.jobs = {}
            self.revoked = False
            self.down = False

    def text(self, path: str) -> str | None:
        with self.lock:
            data = self.files.get(path)
        return None if data is None else data.decode()

    def json(self, path: str):
        t = self.text(path)
        return None if t is None else json.loads(t)

    def write(self, path: str, content: str) -> None:
        """Another device (or the pipeline) commits a file."""
        with self.lock:
            self.files[path] = content.encode()
            self.head = f"c{len(self.commits)}"
            self.commits[self.head] = dict(self.files)


def handler_for(gh: FakeGitHub):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *args) -> None:
            pass

        def send(self, status: int, body: bytes | str | dict | None = None, headers: dict[str, str] | None = None) -> None:
            if isinstance(body, dict):
                body = json.dumps(body)
            data = body.encode() if isinstance(body, str) else (body or b"")
            self.send_response(status)
            for k, v in (headers or {}).items():
                self.send_header(k, v)
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def body(self):
            n = int(self.headers.get("content-length") or 0)
            return json.loads(self.rfile.read(n) or b"{}")

        def route(self, method: str) -> None:
            url = urlparse(self.path)
            q = {k: v[0] for k, v in parse_qs(url.query).items()}
            path = url.path
            gh.log.append(f"{method} {path}")
            time.sleep(gh.slow.get(path, 0))
            if path.startswith("/_control"):
                return self.control(method, path, q)
            if gh.down:
                return self.send(503, "unavailable")
            auth = self.headers.get("authorization", "")
            token = auth.removeprefix("Bearer ") if auth else None
            if path.startswith("/search/"):
                if token is not None and token != GOOD_TOKEN:
                    return self.send(401, {"message": "Bad credentials"})
                return self.search(path, q)
            if token not in (GOOD_TOKEN, BLIND_TOKEN) or (gh.revoked and token == GOOD_TOKEN):
                return self.send(401, {"message": "Bad credentials"}, {"x-ratelimit-remaining": "4999"})
            prefix = f"/repos/{REPO}"
            public = gh.repos.get(path.removeprefix("/repos/").lower())
            if method == "GET" and public:
                return self.send(200, {
                    "id": public["id"], "node_id": public["nodeId"], "full_name": public["nameWithOwner"],
                    "description": public["description"], "language": public["primaryLanguage"], "topics": public["topics"],
                    "archived": public["isArchived"], "private": False, "stargazers_count": public["stars"],
                })
            if not path.startswith(prefix) or token == BLIND_TOKEN:
                return self.send(404, {"message": "Not Found"})
            rest = path[len(prefix):]
            with gh.lock:
                return self.repo(method, rest, q)

        def control(self, method: str, path: str, q: dict[str, str]) -> None:
            if path == "/_control/file":
                t = gh.text(q["path"])
                return self.send(404) if t is None else self.send(200, t)
            self.send(404)

        def search(self, path: str, q: dict[str, str]) -> None:
            term = q.get("q", "")
            if path == "/search/topics":
                items = [{"name": n, "short_description": d} for n, d in TOPICS.items() if term.lower() in n]
                return self.send(200, {"total_count": len(items), "items": items})
            if path == "/search/repositories":
                topic = term.removeprefix("topic:")
                return self.send(200, {"total_count": 3 if topic in TOPICS else 0, "items": []})
            self.send(404)

        def repo(self, method: str, rest: str, q: dict[str, str]) -> None:
            if rest == "" and method == "GET":
                return self.send(200, {"full_name": REPO, "private": True})
            if rest.startswith("/contents/") and method == "GET":
                data = gh.files.get(rest[len("/contents/"):])
                if data is None:
                    return self.send(404, {"message": "Not Found"})
                etag = f'"{sha(data)}"'
                if self.headers.get("if-none-match") == etag:
                    return self.send(304, None, {"etag": etag})
                return self.send(200, data, {"etag": etag})
            if rest == "/git/ref/heads/main" and method == "GET":
                return self.send(200, {"object": {"sha": gh.head}})
            m = re.fullmatch(r"/git/commits/(\w+)", rest)
            if m and method == "GET":
                return self.send(200, {"sha": m[1], "tree": {"sha": f"t-{m[1]}"}})
            if rest == "/git/trees" and method == "POST":
                b = self.body()
                base = gh.commits[b["base_tree"].removeprefix("t-")]
                tree = dict(base)
                for e in b["tree"]:
                    tree[e["path"]] = e["content"].encode()
                tid = f"t{len(gh.trees)}x"
                gh.trees[tid] = tree
                return self.send(201, {"sha": tid})
            if rest == "/git/commits" and method == "POST":
                b = self.body()
                cid = f"c{len(gh.commits)}"
                gh.commits[cid] = gh.trees[b["tree"]]
                gh.commits[cid + ":parent"] = {"": b["parents"][0].encode()}
                gh.commit_messages.append(b["message"])
                return self.send(201, {"sha": cid})
            if rest == "/git/refs/heads/main" and method == "PATCH":
                b = self.body()
                parent = gh.commits[b["sha"] + ":parent"][""].decode()
                if parent != gh.head:
                    return self.send(422, {"message": "Update is not a fast forward"})
                gh.head = b["sha"]
                gh.files = dict(gh.commits[b["sha"]])
                return self.send(200, {"object": {"sha": gh.head}})
            m = re.fullmatch(r"/actions/workflows/([\w.]+)/runs", rest)
            if m:
                return self.send(200, {"total_count": 0, "workflow_runs": []})
            m = re.fullmatch(r"/actions/workflows/([\w.]+)/dispatches", rest)
            if m and method == "POST":
                b = self.body()
                if m[1] not in gh.workflows:
                    return self.send(404, {"message": "Not Found"})
                gh.dispatches.append(m[1])
                if not b.get("return_run_details"):
                    return self.send(204)
                gh.inputs.append(b["inputs"])
                return self.send(200, {"workflow_run_id": 7000 + len(gh.inputs), "run_url": "", "html_url": ""})
            m = re.fullmatch(r"/actions/runs/(\d+)/jobs", rest)
            if m and method == "GET":
                return self.send(200, {"jobs": gh.jobs.get(m[1], [])})
            m = re.fullmatch(r"/actions/runs/(\d+)", rest)
            if m and method == "GET":
                end = gh.conclusions.get(m[1])
                if end == "deleted":
                    return self.send(404, {"message": "Not Found"})
                return self.send(200, {"id": int(m[1]), "status": "completed" if end else "in_progress", "conclusion": end})
            self.send(404, {"message": f"fake has no {method} {rest}"})

        def do_GET(self) -> None:
            self.route("GET")

        def do_POST(self) -> None:
            self.route("POST")

        def do_PATCH(self) -> None:
            self.route("PATCH")

    return Handler


def serve(port: int = 8787) -> tuple[FakeGitHub, ThreadingHTTPServer]:
    gh = FakeGitHub()
    server = ThreadingHTTPServer(("127.0.0.1", port), handler_for(gh))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return gh, server
