#!/usr/bin/env python3
"""
parse_running_config.py — Grab running config and parse it to structured JSON via Netmiko + Genie.

Usage:
    python parse_running_config.py <device_ip> [section]

    section (optional): IOS section keyword — e.g. interface, router ospf, vlan
                        Omit to parse the full running config.

Output:
    JSON to stdout.  Progress messages go to stderr only.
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
    print(f"[*] {msg}", file=sys.stderr, flush=True)


if len(sys.argv) < 2:
    print("Usage: python parse_running_config.py <device_ip> [section]", file=sys.stderr)
    sys.exit(1)

host    = sys.argv[1]
section = " ".join(sys.argv[2:]) if len(sys.argv) > 2 else None
command = "show running-config" + (f" | section {section}" if section else "")

log(f"Connecting to {host} ...")

with ConnectHandler(
    device_type="cisco_ios",
    host=host,
    username=USERNAME,
    password=PASSWORD,
    secret=SECRET,
) as conn:
    conn.enable()

    # use_genie=True tells Netmiko to pass the raw output through Genie's parser
    # and return a structured dict instead of a string.
    # Falls back to a raw string if Genie can't parse (e.g. unsupported section filter).
    log(f"Running: {command}  [Genie parse enabled]")
    output = conn.send_command(command, use_genie=True, read_timeout=60)

if isinstance(output, dict):
    log("Genie parse successful.")
    print(json.dumps({"success": True, "parsed": output}, indent=2, default=str))
else:
    # Genie couldn't parse it — output is the raw string.
    log("Genie parse failed or returned raw string.")
    print(json.dumps({"success": False, "raw": output}, indent=2))
