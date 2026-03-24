#!/usr/bin/env python3
"""
parse_running_config.py — Grab running config and parse it to structured JSON using ciscoconfparse2.

Usage:
    python parse_running_config.py <device_ip>

Output:
    Structured JSON to stdout.  Progress messages go to stderr only.
        python parse_running_config.py 10.0.0.1 | jq .
        python parse_running_config.py 10.0.0.1 > parsed.json
"""

import json
import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from netmiko import ConnectHandler
from ciscoconfparse2 import CiscoConfParse

env_path = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(env_path)

USERNAME = os.getenv("NETWORK_USERNAME")
PASSWORD = os.getenv("NETWORK_PASSWORD")
SECRET   = os.getenv("NETWORK_SECRET")


def log(msg: str) -> None:
    print(f"[*] {msg}", file=sys.stderr, flush=True)


if len(sys.argv) < 2:
    print("Usage: python parse_running_config.py <device_ip>", file=sys.stderr)
    sys.exit(1)

host = sys.argv[1]

# ── 1. Fetch raw running config ───────────────────────────────────────────────

log(f"Connecting to {host} ...")
with ConnectHandler(
    device_type="cisco_ios",
    host=host,
    username=USERNAME,
    password=PASSWORD,
    secret=SECRET,
) as conn:
    conn.enable()
    log("Running: show running-config")
    raw_config = conn.send_command("show running-config", read_timeout=60)

log(f"Received {len(raw_config)} bytes.")

# ── 2. Parse with ciscoconfparse2 ─────────────────────────────────────────────

log("Parsing with ciscoconfparse2 ...")
parse = CiscoConfParse(raw_config.splitlines(), syntax="ios")

result = {}

# ── Hostname ──────────────────────────────────────────────────────────────────
hostname_obj = parse.find_objects(r"^hostname")
result["hostname"] = hostname_obj[0].text.split()[-1] if hostname_obj else ""

# ── Interfaces ────────────────────────────────────────────────────────────────
interfaces = {}
for intf in parse.find_objects(r"^interface"):
    name = intf.text.split(None, 1)[1] if " " in intf.text else intf.text

    def child_val(pattern: str) -> str:
        """Return the first child line matching pattern, stripped of leading whitespace."""
        matches = intf.find_child_objects(pattern)
        return matches[0].text.strip() if matches else ""

    def child_vals(pattern: str) -> list:
        return [c.text.strip() for c in intf.find_child_objects(pattern)]

    shutdown   = bool(intf.find_child_objects(r"^\s+shutdown"))
    desc       = child_val(r"^\s+description")
    switchport = child_val(r"^\s+switchport mode")
    access_vlan= child_val(r"^\s+switchport access vlan")
    trunk_vlans= child_val(r"^\s+switchport trunk allowed vlan")
    ip_addr    = child_val(r"^\s+ip address")
    ip_helper  = child_vals(r"^\s+ip helper-address")
    ospf       = child_val(r"^\s+ip ospf")
    spanning   = child_vals(r"^\s+spanning-tree")
    portfast   = bool(intf.find_child_objects(r"spanning-tree portfast"))
    poe        = child_val(r"^\s+power inline")
    channel    = child_val(r"^\s+channel-group")
    native_vlan= child_val(r"^\s+switchport trunk native vlan")
    voice_vlan = child_val(r"^\s+switchport voice vlan")

    interfaces[name] = {k: v for k, v in {
        "description":        desc.replace("description ", "", 1) if desc else "",
        "shutdown":           shutdown,
        "switchport_mode":    switchport.replace("switchport mode ", "", 1) if switchport else "",
        "access_vlan":        access_vlan.replace("switchport access vlan ", "", 1) if access_vlan else "",
        "trunk_allowed_vlans":trunk_vlans.replace("switchport trunk allowed vlan ", "", 1) if trunk_vlans else "",
        "native_vlan":        native_vlan.replace("switchport trunk native vlan ", "", 1) if native_vlan else "",
        "voice_vlan":         voice_vlan.replace("switchport voice vlan ", "", 1) if voice_vlan else "",
        "ip_address":         ip_addr.replace("ip address ", "", 1) if ip_addr else "",
        "ip_helper":          [h.replace("ip helper-address ", "", 1) for h in ip_helper],
        "ospf":               ospf.replace("ip ospf ", "", 1) if ospf else "",
        "spanning_tree":      [s for s in spanning],
        "portfast":           portfast,
        "power_inline":       poe.replace("power inline ", "", 1) if poe else "",
        "channel_group":      channel.replace("channel-group ", "", 1) if channel else "",
    }.items() if v not in ("", [], False)}

result["interfaces"] = interfaces

# ── VLANs ─────────────────────────────────────────────────────────────────────
vlans = {}
for vlan in parse.find_objects(r"^vlan \d"):
    vid = vlan.text.split()[-1]
    name_child = vlan.find_child_objects(r"^\s+name")
    vlans[vid] = name_child[0].text.strip().replace("name ", "", 1) if name_child else ""
result["vlans"] = vlans

# ── Routing ───────────────────────────────────────────────────────────────────
routing = {}

# OSPF
for ospf_block in parse.find_objects(r"^router ospf"):
    pid = ospf_block.text.split()[-1]
    networks = [c.text.strip() for c in ospf_block.find_child_objects(r"^\s+network")]
    routing.setdefault("ospf", {})[pid] = {"networks": networks}

# EIGRP
for eigrp_block in parse.find_objects(r"^router eigrp"):
    asn = eigrp_block.text.split()[-1]
    networks = [c.text.strip() for c in eigrp_block.find_child_objects(r"^\s+network")]
    routing.setdefault("eigrp", {})[asn] = {"networks": networks}

# Static routes
statics = [o.text.strip() for o in parse.find_objects(r"^ip route")]
if statics:
    routing["static"] = statics

result["routing"] = routing

# ── NTP ───────────────────────────────────────────────────────────────────────
result["ntp"] = [o.text.strip() for o in parse.find_objects(r"^ntp")]

# ── AAA / RADIUS / TACACS ─────────────────────────────────────────────────────
result["aaa"] = [o.text.strip() for o in parse.find_objects(r"^aaa")]

# ── Banners ───────────────────────────────────────────────────────────────────
result["banners"] = [o.text for o in parse.find_objects(r"^banner")]

# ── Global IP settings ────────────────────────────────────────────────────────
result["ip_global"] = [o.text for o in parse.find_objects(r"^ip (?!route|access)")]

log("Parse complete.")
print(json.dumps(result, indent=2, default=str))
