"""Exercise the existing backup script using fake Netmiko and HTTP clients."""
import base64
from pathlib import Path
import os
import runpy
import sys
import types
import unittest
from unittest.mock import Mock, patch

SCRIPT = Path(__file__).resolve().parents[1] / "backup_config.py"
DEVICE = "192.0.2.10"
RUNNING_CONFIG = "interface GigabitEthernet1\n switchport mode access\n"


class BackupTest(unittest.TestCase):
    def run_backup(self, status):
        get = Mock(return_value=Mock(status_code=status, json=lambda: {"sha": "fixture-revision"}))
        requests = types.SimpleNamespace(get=get, post=Mock(), put=Mock())
        requests.post.return_value.status_code = 201
        requests.put.return_value.status_code = 200
        conn = Mock()
        conn.send_command.return_value = RUNNING_CONFIG

        class Connection:
            def __enter__(self):
                return conn

            def __exit__(self, *args):
                return False

        connect = Mock(return_value=Connection())
        modules = {"netmiko": types.SimpleNamespace(ConnectHandler=connect),
                   "dotenv": types.SimpleNamespace(load_dotenv=Mock()), "requests": requests}
        env = {
            "NACC_MANAGED_CHILD": "true", "GITEA_URL": "https://example.invalid",
            "GITEA_TOKEN": "fixture-only", "GITEA_BACKUP_REPO": "fixture/repo",
            "NETWORK_SSH_KNOWN_HOSTS": "/dev/null",
        }
        with patch.dict(sys.modules, modules), patch.dict(os.environ, env, clear=True), patch.object(
            sys, "argv", [str(SCRIPT), DEVICE, "TEST", "fixture-switch"]
        ):
            runpy.run_path(str(SCRIPT), run_name="__main__")

        conn.send_command.assert_called_once_with("show running-config")
        self.assertTrue(connect.call_args.kwargs["ssh_strict"])
        self.assertTrue(connect.call_args.kwargs["alt_host_keys"])
        self.assertFalse(requests.get.call_args.kwargs["allow_redirects"])
        return requests

    def test_creates_a_missing_backup(self):
        requests = self.run_backup(404)
        requests.put.assert_not_called()
        payload = requests.post.call_args.kwargs["json"]
        self.assertEqual(base64.b64decode(payload["content"]).decode(), RUNNING_CONFIG)
        self.assertNotIn("sha", payload)

    def test_updates_an_existing_backup_with_revision(self):
        requests = self.run_backup(200)
        requests.post.assert_not_called()
        self.assertEqual(requests.put.call_args.kwargs["json"]["sha"], "fixture-revision")


if __name__ == "__main__":
    unittest.main()
