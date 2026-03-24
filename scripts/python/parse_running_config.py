#!/usr/bin/env python3
"""
parse_running_config.py — Grab running config and parse it to structured JSON using pyATS/Genie.

Usage:
    python parse_running_config.py <device_ip> [section]

    section (optional): IOS section keyword passed to 'show running-config | section <X>'
                        e.g.  interface   router ospf   vlan   line   ip access-list
                        Omit to fetch and parse the full running config.

Output:
    Structured JSON to stdout — stderr carries progress messages only.
    Pipe to a file or jq for inspection:
        python parse_running_config.py 10.0.0.1 | jq .
        python parse_running_config.py 10.0.0.1 > parsed.json
"""

import json
import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from netmiko import ConnectHandler

env_path = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(env_path)

USERNAME = os.getenv("NETWORK_USERNAME")
PASSWORD = os.getenv("NETWORK_PASSWORD")
SECRET   = os.getenv("NETWORK_SECRET")


def log(msg: str) -> None:
    """Write progress to stderr so stdout stays clean JSON."""
    print(f"[*] {msg}", file=sys.stderr, flush=True)


def warn(msg: str) -> None:
    print(f"[!] {msg}", file=sys.stderr, flush=True)


# ── Args ──────────────────────────────────────────────────────────────────────

if len(sys.argv) < 2:
    print("Usage: python parse_running_config.py <device_ip> [section]", file=sys.stderr)
    sys.exit(1)

host    = sys.argv[1]
section = " ".join(sys.argv[2:]) if len(sys.argv) > 2 else None
command = "show running-config" + (f" | section {section}" if section else "")

# ── 1. Fetch raw config ───────────────────────────────────────────────────────

log(f"Connecting to {host} ...")
with ConnectHandler(
    device_type="cisco_ios",
    host=host,
    username=USERNAME,
    password=PASSWORD,
    secret=SECRET,
) as conn:
    conn.enable()
    log(f"Running: {command}")
    raw_output = conn.send_command(command, read_timeout=60)

log(f"Received {len(raw_output)} bytes of config output.")

# ── 2. Parse with Genie ───────────────────────────────────────────────────────

log("Parsing with pyATS/Genie ...")

try:
    import pyats.topology as topo

    # Build a minimal in-memory testbed — no real connection needed, just enough
    # for Genie to resolve the correct parser for IOS-XE.
    testbed = topo.loader.load({
        "devices": {
            "switch": {
                "type":        "switch",
                "os":          "iosxe",
                "platform":    "cat9k",
                "connections": {},
            }
        }
    })
    device = testbed.devices["switch"]

    # parse() with output= skips the SSH call and uses the string we already have.
    parsed = device.parse("show running-config", output=raw_output)
    log("Parse successful.")
    print(json.dumps(parsed, indent=2, default=str))

except Exception as exc:
    warn(f"Genie parse failed: {exc}")
    warn("Falling back to raw output wrapped in JSON.")
    print(json.dumps({"raw": raw_output}, indent=2))
