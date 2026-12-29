"""Drives the app on a device or emulator the way a user does: taps, typing, swipes, screenshots.

Finds elements through `uiautomator dump`, so tests read like a user's actions.
"""
from __future__ import annotations

import functools
import os
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path

ADB = os.environ.get("ADB") or (
    str(Path(os.environ["LOCALAPPDATA"]) / "Android/Sdk/platform-tools/adb.exe") if "LOCALAPPDATA" in os.environ else "adb"
)
PKG = "app.repodigest"
AVD = "repodigest_api36"
SHOTS = Path(__file__).parent / "out"
PORT = 8787


# What adb prints when the transport dropped before the command reached the device: safe to retry.
TRANSPORT_LOST = re.compile(r"device offline|device '.*' not found|no devices|closed|protocol fault|connection reset", re.I)


def adb(*args: str, check: bool = True) -> str:
    if args[0] == "shell":
        return _shell(" ".join(args[1:]), check)
    # The headless emulator's adb transport sometimes reconnects under load; wait for it rather than fail the test.
    for attempt in range(3):
        r = subprocess.run([ADB, *args], capture_output=True, text=True, encoding="utf-8")
        if r.returncode == 0 or not TRANSPORT_LOST.search(r.stderr) or attempt == 2:
            break
        print(f"adb transport lost ({r.stderr.strip()}), waiting for the device")
        subprocess.run([ADB, "wait-for-device"], timeout=60)
    if check and r.returncode != 0:
        raise subprocess.CalledProcessError(r.returncode, [ADB, *args], r.stdout, r.stderr)
    return r.stdout


_device = None


def _shell(command: str, check: bool) -> str:
    """A shell command over a socket to the adb server: about 25 ms less than starting an `adb` process each time.

    Joined with spaces and parsed by the device's shell, exactly as `adb shell a b c` does.
    """
    global _device
    import adbutils
    for attempt in range(3):
        try:
            if _device is None:
                _device = adbutils.adb.device(os.environ.get("ANDROID_SERIAL"))
            r = _device.shell2(command, timeout=60)
            break
        except adbutils.AdbError as e:  # the transport dropped: wait for the device and retry
            if attempt == 2:
                raise
            print(f"adb transport lost ({e}), waiting for the device")
            _device = None
            subprocess.run([ADB, "wait-for-device"], timeout=60)
    if check and r.returncode != 0:
        raise subprocess.CalledProcessError(r.returncode, ["adb", "shell", command], r.output)
    return r.output


@dataclass
class Node:
    text: str
    desc: str
    bounds: tuple[int, int, int, int]
    checked: bool
    enabled: bool
    focused: bool

    @property
    def center(self) -> tuple[int, int]:
        x1, y1, x2, y2 = self.bounds
        return (x1 + x2) // 2, (y1 + y2) // 2

    @property
    def label(self) -> str:
        return self.text or self.desc


_u2 = None


def _dump() -> str:
    """The window hierarchy as XML, from one long-lived uiautomator2 server on the device.

    A fresh `uiautomator dump` process takes about 2 s on the emulator (JVM startup), which was most of the
    suite's run time; the persistent server answers in under 0.1 s with the same XML.
    """
    global _u2
    import uiautomator2
    for attempt in range(3):
        try:
            if _u2 is None:
                _u2 = uiautomator2.connect(os.environ.get("ANDROID_SERIAL"))
            return _u2.dump_hierarchy()
        except Exception as e:  # the server or the adb transport dropped: reconnect
            if attempt == 2:
                raise RuntimeError(f"window dump failed: {e}") from e
            print(f"window dump failed ({e}), reconnecting")
            _u2 = None
            subprocess.run([ADB, "wait-for-device"], timeout=60)
            time.sleep(1)
    raise AssertionError("unreachable")


def nodes() -> list[Node]:
    xml = _dump()
    found = []

    def walk(el, parent_enabled: bool) -> None:
        for n in el.findall("node"):
            # Compose puts `enabled` on the clickable node (a button), not on the text inside it.
            enabled = parent_enabled and n.get("enabled") == "true"
            b = [int(v) for v in re.findall(r"\d+", n.get("bounds", ""))]
            found.append(Node(
                n.get("text", ""), n.get("content-desc", ""), tuple(b),  # type: ignore[arg-type]
                n.get("checked") == "true", enabled, n.get("focused") == "true",
            ))
            walk(n, enabled)

    walk(ET.fromstring(xml), True)
    return found


@functools.cache
def screen_size() -> tuple[int, int]:
    w, h = re.search(r"(\d+)x(\d+)", adb("shell", "wm", "size")).groups()
    return int(w), int(h)


def visible(n: Node) -> bool:
    x1, y1, x2, y2 = n.bounds
    return x2 > x1 and y2 > y1


def matches(pattern: str, timeout: float = 8) -> list[Node]:
    rx = re.compile(pattern)
    end = time.time() + timeout
    while True:
        found = [n for n in nodes() if visible(n) and (rx.search(n.text) or rx.search(n.desc))]
        if found or time.time() > end:
            return found
        time.sleep(0.15)


def find(pattern: str, timeout: float = 8) -> Node:
    """First on-screen node whose text or content description matches the regex."""
    found = matches(pattern, timeout)
    if found:
        return found[0]
    raise AssertionError(f"not on screen: {pattern!r}\n" + "\n".join(f"  {n.text!r} / {n.desc!r}" for n in nodes() if n.text or n.desc))


def absent(pattern: str, timeout: float = 4) -> None:
    rx = re.compile(pattern)
    end = time.time() + timeout
    while time.time() < end:
        if not any(visible(n) and (rx.search(n.text) or rx.search(n.desc)) for n in nodes()):
            return
        time.sleep(0.15)
    raise AssertionError(f"still on screen: {pattern!r}")


def settle(timeout: float = 2) -> None:
    """Wait until the screen stops changing after an action, so the next check sees its result, not the old screen."""
    time.sleep(0.1)
    end = time.time() + timeout
    last = None
    while time.time() < end:
        now = [(n.text, n.desc, n.bounds) for n in nodes()]
        if now == last:
            return
        last = now
        time.sleep(0.1)


def tap_at(x: int, y: int) -> None:
    adb("shell", "input", "tap", str(x), str(y))
    settle()


def tap(pattern: str, timeout: float = 8) -> Node:
    n = find(pattern, timeout)
    tap_at(*n.center)
    return n


def scroll_to(pattern: str, max_swipes: int = 8) -> Node:
    """Scroll the screen up until a node matching the pattern is fully clear of the bottom chrome."""
    _, h = screen_size()
    for _ in range(max_swipes):
        found = matches(pattern, timeout=1)
        if found and found[0].bounds[3] < h * 0.62:
            return found[0]
        swipe_up(short=True)
    return find(pattern)


def type_text(text: str) -> None:
    adb("shell", "input", "text", text.replace(" ", "%s").replace("'", "\\'").replace("|", "\\|").replace("&", "\\&"))
    settle()


def hide_keyboard() -> None:
    # Filter on the device: the full dump is large and its transfer sometimes fails with exit 255.
    if "mInputShown=true" in adb("shell", "dumpsys input_method | grep -m1 mInputShown=true", check=False):
        back()


def swipe(x1: int, y1: int, x2: int, y2: int, ms: int = 250) -> None:
    adb("shell", "input", "swipe", str(x1), str(y1), str(x2), str(y2), str(ms))
    settle()


def swipe_up(short: bool = False) -> None:
    w, h = screen_size()
    swipe(w // 2, int(h * 0.6), w // 2, int(h * (0.4 if short else 0.2)), 300)


def scroll_to_top() -> None:
    w, h = screen_size()
    for _ in range(4):
        swipe(w // 2, int(h * 0.3), w // 2, int(h * 0.75), 200)


def back() -> None:
    adb("shell", "input", "keyevent", "KEYCODE_BACK")
    settle()


def shot(name: str) -> Path:
    SHOTS.mkdir(exist_ok=True)
    path = SHOTS / f"{name}.png"
    with open(path, "wb") as f:
        f.write(subprocess.run([ADB, "exec-out", "screencap", "-p"], capture_output=True, check=True).stdout)
    return path


def debug(**extras: str) -> None:
    """Debug-build hooks: api=<base url|clear>, now=<ISO instant|clear>, token=<token>, sync=now, clip=<text>."""
    require_emulator()
    args = []
    for k, v in extras.items():
        args += ["--es", k, v]
    # Returns once the receiver has finished (sync=now holds it with goAsync until the sync is done).
    adb("shell", "am", "broadcast", "-n", f"{PKG}/.debug.DebugReceiver", *args)


def set_online(online: bool) -> None:
    require_emulator()
    adb("shell", "cmd", "connectivity", "airplane-mode", "disable" if online else "enable")
    time.sleep(3)


def require_emulator() -> None:
    """Refuses to go on unless adb is told to use an emulator: the phone runs the real app under the same
    package name, with the user's token."""
    serial = os.environ.get("ANDROID_SERIAL", "")
    if not serial.startswith("emulator-"):
        raise RuntimeError(f"ANDROID_SERIAL is {serial!r}, not an emulator: this would erase the app's data on a real phone. "
                           "Set it, for example ANDROID_SERIAL=emulator-5556.")


def require_own_avd() -> None:
    """Another project's emulator can run on the port that ANDROID_SERIAL names."""
    avd = adb("emu", "avd", "name").split()[0]
    if avd != AVD:
        raise RuntimeError(f"ANDROID_SERIAL names the emulator {avd}, not {AVD}: it belongs to another project.")


def fresh_start(now: str = "2026-12-15T01:00:00Z", token: str | None = None, notifications: bool = True) -> None:
    """Clean install state, pointed at the fake GitHub, at a fixed time (09:00 in Singapore).

    With a token, the app is already set up: the token is stored and the data repo synced before it opens.
    Without notifications, the app has to ask for them, as on a new phone.
    """
    require_emulator()
    adb("shell", "pm", "clear", PKG)
    if notifications:
        adb("shell", "pm", "grant", PKG, "android.permission.POST_NOTIFICATIONS")
    # The emulator's alias for the host's loopback: unlike `adb reverse`, it survives adb reconnecting.
    debug(api=f"http://10.0.2.2:{PORT}", now=now, **({"token": token, "sync": "now"} if token else {}))
    launch()


def launch() -> None:
    adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard", check=False)
    adb("shell", "am", "force-stop", PKG)
    adb("shell", "am", "start", "-n", f"{PKG}/.MainActivity")
    find("(?i)set up this device|access expired|your interests|quest board|no digest yet", timeout=15)


def share_text(text: str) -> None:
    """Another app shares text to this one, as the Claude app does with a reply."""
    require_emulator()
    quoted = "'" + text.replace("'", "'\\''") + "'"
    adb("shell", "am", "start", "-a", "android.intent.action.SEND", "-t", "text/plain", "-n", f"{PKG}/.MainActivity",
        "--es", "android.intent.extra.TEXT", quoted)


def notifications() -> str:
    """The texts of this app's notifications, one line each, e.g. `title | text | 34`."""
    dump = adb("shell", "dumpsys notification --noredact")
    shown = []
    for record in re.split(r"(?=NotificationRecord\()", dump.split("Notification List:")[-1].split("mArchive")[0])[1:]:
        if f"pkg={PKG} " not in record:
            continue
        value = lambda key: (re.search(rf"android\.{key}=\w+ \((.*?)\)\n", record, re.S) or ["", ""])[1]
        shown.append(" | ".join(value(k) for k in ("title", "text", "progress")))
    return "\n".join(shown)


def open_notification(pattern: str) -> None:
    adb("shell", "cmd", "statusbar", "expand-notifications")
    tap(pattern)


def top_activity() -> str:
    return adb("shell", "dumpsys activity activities | grep -m1 topResumedActivity")


def home() -> None:
    adb("shell", "input", "keyevent", "KEYCODE_HOME")
    settle()


def wait_for(check, timeout: float = 15, what: str = "condition"):
    end = time.time() + timeout
    while time.time() < end:
        value = check()
        if value:
            return value
        time.sleep(0.5)
    raise AssertionError(f"timed out waiting for {what}")


def read_png(path: Path) -> tuple[int, int, int, bytes]:
    """(width, height, bytes per pixel, raw rows) of an 8-bit RGB/RGBA PNG like screencap writes."""
    import struct
    import zlib
    raw = path.read_bytes()
    pos, idat, w = 8, b"", 0
    while pos < len(raw):
        n, kind = struct.unpack(">I4s", raw[pos:pos + 8])
        body = raw[pos + 8:pos + 8 + n]
        if kind == b"IHDR":
            w, h, depth, color = struct.unpack(">IIBB", body[:10])
            assert depth == 8 and color in (2, 6), "only 8-bit RGB(A)"
            bpp = 4 if color == 6 else 3
        elif kind == b"IDAT":
            idat += body
        pos += 12 + n
    data, stride, out, prev = zlib.decompress(idat), w * bpp, bytearray(), bytearray(w * bpp)
    for y in range(h):
        f, line = data[y * (stride + 1)], bytearray(data[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
        for i in range(stride):
            a = line[i - bpp] if i >= bpp else 0
            b, c = prev[i], prev[i - bpp] if i >= bpp else 0
            if f == 1: line[i] = (line[i] + a) & 255
            elif f == 2: line[i] = (line[i] + b) & 255
            elif f == 3: line[i] = (line[i] + (a + b) // 2) & 255
            elif f == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[i] = (line[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        out += line
        prev = line
    return w, h, bpp, bytes(out)


def colours_in(path: Path, box: tuple[int, int, int, int]) -> int:
    """Distinct colours (4 bits per channel) inside a box of a screenshot."""
    w, _, bpp, px = read_png(path)
    x1, y1, x2, y2 = box
    seen = set()
    for y in range(y1, y2, 2):
        row = y * w * bpp
        for x in range(x1, x2, 2):
            i = row + x * bpp
            seen.add((px[i] >> 4, px[i + 1] >> 4, px[i + 2] >> 4))
    return len(seen)


def assert_painted(name: str, box: tuple[int, int, int, int], min_colours: int = 150, timeout: float = 10) -> Path:
    """The Live2D portrait gets drawn: a character has far more colours than the crest stand-in's gold gradient.

    Keeps taking screenshots for a while, since the GL view draws its first frame a moment after it appears.
    """
    end = time.time() + timeout
    while True:
        path = shot(name)
        n = colours_in(path, box)
        if n >= min_colours:
            return path
        if time.time() > end:
            raise AssertionError(f"only {n} colours in {box}: the portrait looks blank or is the stand-in")
        time.sleep(0.5)
