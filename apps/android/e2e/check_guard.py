"""Proves, with no device, that wiping the app and using its debug hooks is refused on anything but an emulator.

Run: python e2e/check_guard.py (part of scripts/verify.sh; pytest does not collect it, since the suite needs a device).
"""
import os
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent))

import device as d


class Guard(unittest.TestCase):
    def test_a_phone_or_no_serial_is_refused_before_any_adb_call(self):
        for serial in (None, "", "R5CX1234567", "adb-R5CX1234567-abc._adb-tls-connect._tcp", "192.168.1.20:41234"):
            env = {} if serial is None else {"ANDROID_SERIAL": serial}
            with self.subTest(serial=serial), mock.patch.object(d, "adb") as adb, mock.patch.dict(os.environ):
                os.environ.pop("ANDROID_SERIAL", None)
                os.environ.update(env)
                for wipe in (d.fresh_start, lambda: d.debug(now="clear"), lambda: d.set_online(False)):
                    with self.assertRaisesRegex(RuntimeError, "not an emulator"):
                        wipe()
                adb.assert_not_called()

    def test_an_emulator_is_wiped(self):
        with mock.patch.object(d, "adb") as adb, mock.patch.object(d, "launch"), mock.patch.object(d, "debug"), \
                mock.patch.dict(os.environ, {"ANDROID_SERIAL": "emulator-5556"}):
            d.fresh_start()
        adb.assert_any_call("shell", "pm", "clear", d.PKG)

    def test_the_emulator_of_another_project_is_refused(self):
        with mock.patch.object(d, "adb", return_value="goals_api36\r\nOK"), self.assertRaisesRegex(RuntimeError, "another project"):
            d.require_own_avd()
        with mock.patch.object(d, "adb", return_value=f"{d.AVD}\nOK"):
            d.require_own_avd()


if __name__ == "__main__":
    unittest.main()
