"""
config_parser.py — ciscoconfparse2-based IOS running-config parser.

Usage:
    python3 config_parser.py <path-to-cfg-file>

Outputs structured JSON to stdout. On parse failure, outputs:
    { "error": "<message>" }

Resource types returned:
    hostname, vlans, interfaces (with L2/L3/port-security/STP details),
    snmp, logging
"""

import json
import re
import sys

try:
    from ciscoconfparse2 import CiscoConfParse
except ImportError as exc:
    print(json.dumps({"error": f"ciscoconfparse2 not installed: {exc}"}))
    sys.exit(1)


# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────

def _child_text(iface_obj, pattern: str) -> str | None:
    """Return the full text of the first child line matching *pattern*, or None."""
    for child in iface_obj.children:
        if re.search(pattern, child.text, re.IGNORECASE):
            return child.text.strip()
    return None


def _child_val(iface_obj, pattern: str, group: int = 1) -> str | None:
    """Return captured group from the first matching child line, or None."""
    for child in iface_obj.children:
        m = re.search(pattern, child.text, re.IGNORECASE)
        if m:
            return m.group(group)
    return None


def _expand_vlan_range(vlan_str: str) -> list[int]:
    """Expand '10,20-22,30' into [10, 20, 21, 22, 30]."""
    result: list[int] = []
    for part in vlan_str.split(","):
        part = part.strip()
        if "-" in part:
            lo, hi = part.split("-", 1)
            try:
                result.extend(range(int(lo), int(hi) + 1))
            except ValueError:
                pass
        else:
            try:
                result.append(int(part))
            except ValueError:
                pass
    return result


# ─────────────────────────────────────────────────────────────────────────────
# Section parsers
# ─────────────────────────────────────────────────────────────────────────────

def _parse_vlans(parse) -> list[dict]:
    vlans: list[dict] = []
    for obj in parse.find_objects(r"^vlan \d"):
        m = re.match(r"^vlan (\d+)", obj.text.strip())
        if not m:
            continue
        vlan_id = int(m.group(1))
        name = ""
        state = "active"
        for child in obj.children:
            ct = child.text.strip()
            nm = re.match(r"name\s+(.+)", ct, re.IGNORECASE)
            if nm:
                name = nm.group(1)
            sm = re.match(r"state\s+(\S+)", ct, re.IGNORECASE)
            if sm:
                state = sm.group(1)
        vlans.append({"id": vlan_id, "name": name, "state": state})
    return sorted(vlans, key=lambda v: v["id"])


def _parse_interfaces(parse) -> list[dict]:
    interfaces: list[dict] = []
    for obj in parse.find_objects(r"^interface "):
        name = re.sub(r"^interface\s+", "", obj.text.strip(), flags=re.IGNORECASE)

        # Admin state — presence of "shutdown" child means disabled
        shutdown = _child_text(obj, r"^\s*shutdown$") is not None
        enabled = not shutdown

        # Description
        description = _child_val(obj, r"^\s*description\s+(.+)") or ""

        # Switchport mode
        raw_mode = _child_val(obj, r"^\s*switchport mode\s+(\S+)") or ""
        if raw_mode in ("access",):
            mode = "access"
        elif raw_mode in ("trunk",):
            mode = "trunk"
        elif _child_text(obj, r"^\s*no switchport"):
            mode = "routed"
        elif _child_text(obj, r"^\s*ip address"):
            # Catches: ip address <x> <mask>, ip address dhcp, ip address negotiated
            mode = "routed"
        else:
            mode = "unknown"

        # Access VLAN
        access_vlan_str = _child_val(obj, r"^\s*switchport access vlan\s+(\d+)")
        access_vlan = int(access_vlan_str) if access_vlan_str else None

        # Trunk VLANs
        trunk_allowed_str = _child_val(obj, r"^\s*switchport trunk allowed vlan\s+(.+)")
        trunk_allowed_vlans = _expand_vlan_range(trunk_allowed_str) if trunk_allowed_str else []

        trunk_native_str = _child_val(obj, r"^\s*switchport trunk native vlan\s+(\d+)")
        trunk_native_vlan = int(trunk_native_str) if trunk_native_str else None

        # IP address (for L3 interfaces) — use presence-only check so 'ip address dhcp'
        # and 'ip address negotiated' also classify as routed, not unknown.
        ip_address = _child_val(obj, r"^\s*ip address\s+(\S+\s+\S+)")

        # Port security
        ps_enabled = _child_text(obj, r"^\s*switchport port-security$") is not None
        ps_max_str = _child_val(obj, r"^\s*switchport port-security maximum\s+(\d+)")
        ps_violation = _child_val(obj, r"^\s*switchport port-security violation\s+(\S+)")
        ps_macs: list[str] = []
        for child in obj.children:
            mm = re.search(r"switchport port-security mac-address\s+(\S+)", child.text, re.IGNORECASE)
            if mm:
                ps_macs.append(mm.group(1))

        # Spanning-tree
        stp_portfast = _child_text(obj, r"^\s*spanning-tree portfast") is not None
        stp_bpduguard = _child_text(obj, r"^\s*spanning-tree bpduguard enable") is not None

        interfaces.append({
            "name": name,
            "description": description,
            "enabled": enabled,
            "mode": mode,
            "access_vlan": access_vlan,
            "trunk_native_vlan": trunk_native_vlan,
            "trunk_allowed_vlans": trunk_allowed_vlans,
            "ip_address": ip_address,
            "port_security": {
                "enabled": ps_enabled,
                "maximum": int(ps_max_str) if ps_max_str else None,
                "violation": ps_violation,
                "mac_addresses": ps_macs,
            },
            "spanning_tree": {
                "portfast": stp_portfast,
                "bpduguard": stp_bpduguard,
            },
        })
    return interfaces


def _parse_snmp(parse) -> dict:
    communities: list[str] = []
    hosts: list[str] = []
    location = ""
    contact = ""

    for obj in parse.find_objects(r"^snmp-server "):
        t = obj.text.strip()
        mc = re.match(r"snmp-server community\s+(\S+)", t, re.IGNORECASE)
        if mc:
            communities.append(mc.group(1))
        mh = re.match(r"snmp-server host\s+(\S+)", t, re.IGNORECASE)
        if mh:
            hosts.append(mh.group(1))
        ml = re.match(r"snmp-server location\s+(.+)", t, re.IGNORECASE)
        if ml:
            location = ml.group(1)
        mco = re.match(r"snmp-server contact\s+(.+)", t, re.IGNORECASE)
        if mco:
            contact = mco.group(1)

    return {"communities": communities, "hosts": hosts, "location": location, "contact": contact}


def _parse_logging(parse) -> dict:
    hosts: list[str] = []
    buffered: int | None = None
    source_interface = ""

    for obj in parse.find_objects(r"^logging "):
        t = obj.text.strip()
        mh = re.match(r"logging\s+(?:host\s+)?(\d+\.\d+\.\d+\.\d+)", t, re.IGNORECASE)
        if mh:
            hosts.append(mh.group(1))
        mb = re.match(r"logging buffered\s+(\d+)", t, re.IGNORECASE)
        if mb:
            buffered = int(mb.group(1))
        ms = re.match(r"logging source-interface\s+(\S+)", t, re.IGNORECASE)
        if ms:
            source_interface = ms.group(1)

    return {"hosts": hosts, "buffered": buffered, "source_interface": source_interface}


def _parse_globals(parse) -> dict:
    """Parse global (device-level) settings: NTP, STP, VTP."""
    ntp_servers: list[str] = []
    for obj in parse.find_objects(r"^ntp server "):
        m = re.match(r"ntp server\s+(\S+)", obj.text.strip(), re.IGNORECASE)
        if m:
            ntp_servers.append(m.group(1))

    ntp_source_objs = parse.find_objects(r"^ntp source")
    ntp_source = ""
    if ntp_source_objs:
        m = re.match(r"ntp source\s+(.+)", ntp_source_objs[0].text.strip(), re.IGNORECASE)
        if m:
            ntp_source = m.group(1).strip()

    stp_mode_objs = parse.find_objects(r"^spanning-tree mode")
    stp_mode = ""
    if stp_mode_objs:
        m = re.match(r"spanning-tree mode\s+(\S+)", stp_mode_objs[0].text.strip(), re.IGNORECASE)
        if m:
            stp_mode = m.group(1)

    stp_portfast_default = bool(parse.find_objects(r"^spanning-tree portfast default"))
    stp_bpduguard_default = bool(parse.find_objects(r"^spanning-tree portfast bpduguard default"))

    vtp_mode_objs = parse.find_objects(r"^vtp mode")
    vtp_mode = ""
    if vtp_mode_objs:
        m = re.match(r"vtp mode\s+(\S+)", vtp_mode_objs[0].text.strip(), re.IGNORECASE)
        if m:
            vtp_mode = m.group(1)

    vtp_domain_objs = parse.find_objects(r"^vtp domain")
    vtp_domain = ""
    if vtp_domain_objs:
        m = re.match(r"vtp domain\s+(.+)", vtp_domain_objs[0].text.strip(), re.IGNORECASE)
        if m:
            vtp_domain = m.group(1).strip()

    return {
        "ntp_servers": ntp_servers,
        "ntp_source": ntp_source,
        "spanning_tree_mode": stp_mode,
        "spanning_tree_portfast_default": stp_portfast_default,
        "spanning_tree_bpduguard_default": stp_bpduguard_default,
        "vtp_mode": vtp_mode,
        "vtp_domain": vtp_domain,
    }


# ─────────────────────────────────────────────────────────────────────────────
# Main
# ─────────────────────────────────────────────────────────────────────────────

def parse_config(config_text: str) -> dict:
    lines = config_text.splitlines()
    parse = CiscoConfParse(lines, syntax="ios")

    hostname_objs = parse.find_objects(r"^hostname\s")
    hostname = ""
    if hostname_objs:
        m = re.match(r"^hostname\s+(\S+)", hostname_objs[0].text.strip())
        if m:
            hostname = m.group(1)

    return {
        "hostname": hostname,
        "vlans": _parse_vlans(parse),
        "interfaces": _parse_interfaces(parse),
        "snmp": _parse_snmp(parse),
        "logging": _parse_logging(parse),
        "globals": _parse_globals(parse),
    }


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Usage: config_parser.py <config-file>"}))
        sys.exit(1)

    cfg_file = sys.argv[1]
    try:
        with open(cfg_file, "r", encoding="utf-8", errors="replace") as fh:
            raw = fh.read()
    except OSError as exc:
        print(json.dumps({"error": f"Cannot read file {cfg_file}: {exc}"}))
        sys.exit(1)

    try:
        result = parse_config(raw)
        print(json.dumps(result))
    except Exception as exc:  # noqa: BLE001
        print(json.dumps({"error": f"Parse failed: {exc}"}))
        sys.exit(1)
