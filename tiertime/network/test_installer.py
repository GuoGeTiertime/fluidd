import hashlib
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import install_network as module


class InstallerTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.source = Path(temp.name)
        self.dest = self.source / "tiertime-network"
        self.systemd = self.source / "systemd"
        self.systemd.mkdir()
        self.files = {module.HELPER:b"contents",module.SERVICE:b"unit"}
        for filename, contents in self.files.items():
            (self.source / filename).write_bytes(contents)
        self.pins = {k:hashlib.sha256(v).hexdigest() for k,v in self.files.items()}
        patches = [patch.object(module, "network_available",return_value=True),
                   patch.object(module, "control",return_value=False)]
        self.available,self.control = [p.start() for p in patches]
        for p in patches:
            self.addCleanup(p.stop)

    def deploy(self):
        module.install_network(self.source,self.pins,self.dest,self.systemd)

    def test_install_verifies_file_bytes(self):
        self.deploy()
        self.assertEqual((self.dest/module.HELPER).read_bytes(),self.files[module.HELPER])
        self.assertEqual((self.systemd/module.SERVICE).read_bytes(),self.files[module.SERVICE])
        self.control.assert_any_call("enable",module.SERVICE)
        self.control.assert_any_call("restart",module.SERVICE)

    def test_unavailable(self):
        self.available.return_value=False
        self.deploy()
        self.assertFalse(self.dest.exists())
        self.control.assert_not_called()

    def test_corrupt_payload(self):
        (self.source/module.HELPER).write_bytes(b"corrupt")
        with self.assertRaisesRegex(RuntimeError,"checksum"):
            self.deploy()
        self.control.assert_not_called()
        self.assertFalse(self.dest.exists())

    def test_conflict(self):
        existing=self.systemd/module.SERVICE
        existing.write_bytes(b"third-party")
        with self.assertRaises(RuntimeError):
            self.deploy()
        self.assertEqual(existing.read_bytes(),b"third-party")

    def test_link(self):
        self.dest.symlink_to(self.source)
        with self.assertRaisesRegex(RuntimeError,"path"):
            self.deploy()
        self.control.assert_not_called()

    def test_restart_failure_restores_prior_state(self):
        def run(*args,**_):
            if args[0]=="restart":
                raise RuntimeError("failed start")
            return False
        self.control.side_effect=run
        with self.assertRaisesRegex(RuntimeError,"failed start"):
            self.deploy()
        self.assertFalse((self.systemd/module.SERVICE).exists())
        self.assertFalse(self.dest.exists())
        self.control.assert_any_call("disable",module.SERVICE,required=False)


if __name__ == "__main__":
    unittest.main()
