"""Print the address:port of a phone with wireless debugging on, or nothing. `adb mdns services` can miss one that is there.

Run: uv run --no-project --with zeroconf python find-phone.py
"""
import threading

from zeroconf import IPVersion, ServiceBrowser, Zeroconf

SERVICE = "_adb-tls-connect._tcp.local."
WAIT_S = 5


class Listener:
    def __init__(self) -> None:
        self.phone: str | None = None
        self.found = threading.Event()

    def add_service(self, zeroconf: Zeroconf, kind: str, name: str) -> None:
        info = zeroconf.get_service_info(kind, name, timeout=3000)
        if info and (addresses := info.parsed_addresses(IPVersion.V4Only)):
            self.phone = f"{addresses[0]}:{info.port}"
            self.found.set()

    def update_service(self, *_: object) -> None: ...

    def remove_service(self, *_: object) -> None: ...


with Zeroconf(ip_version=IPVersion.V4Only) as zeroconf:
    listener = Listener()
    ServiceBrowser(zeroconf, SERVICE, listener)
    listener.found.wait(WAIT_S)
    if listener.phone:
        print(listener.phone)
