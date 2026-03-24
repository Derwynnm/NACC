#!/usr/bin/env python3
"""
parse_running_config.py — Full running-config parser for Ansible declarative config use.

Captures every configurable section a Cisco Catalyst IOS/IOS-XE switch can have,
structured as JSON suitable for driving Ansible ios_config, ios_vlans, ios_interfaces, etc.

Usage:
    python parse_running_config.py <device_ip>
    python parse_running_config.py 10.0.0.1 | jq .
    python parse_running_config.py 10.0.0.1 > parsed.json
"""

import json
import os
import re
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


def first(objs: list, strip_prefix: str = "") -> str:
    """Return text of first match, optionally stripping a prefix."""
    if not objs:
        return ""
    text = objs[0].text.strip()
    return text[len(strip_prefix):].strip() if strip_prefix and text.startswith(strip_prefix) else text


def all_text(objs: list, strip_prefix: str = "") -> list:
    out = []
    for o in objs:
        t = o.text.strip()
        out.append(t[len(strip_prefix):].strip() if strip_prefix and t.startswith(strip_prefix) else t)
    return out


def parse_block(block_obj) -> list:
    """Return all child lines of a block as stripped strings."""
    return [c.text.strip() for c in block_obj.children]


if len(sys.argv) < 2:
    print("Usage: python parse_running_config.py <device_ip>", file=sys.stderr)
    sys.exit(1)

host = sys.argv[1]

# ─────────────────────────────────────────────────────────────────────────────
# 1. Fetch raw running config
# ─────────────────────────────────────────────────────────────────────────────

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

# ─────────────────────────────────────────────────────────────────────────────
# 2. Parse
# ─────────────────────────────────────────────────────────────────────────────

log("Parsing ...")
parse = CiscoConfParse(raw_config.splitlines(), syntax="ios")
result = {}

# ── Hostname ──────────────────────────────────────────────────────────────────
result["hostname"] = first(parse.find_objects(r"^hostname\s"), "hostname")

# ── Version / boot ────────────────────────────────────────────────────────────
result["version"]  = first(parse.find_objects(r"^version\s"), "version")
result["boot"]     = all_text(parse.find_objects(r"^boot "))
result["license"]  = all_text(parse.find_objects(r"^license "))

# ── Enable secret / password ──────────────────────────────────────────────────
result["enable_secret"]   = all_text(parse.find_objects(r"^enable secret"))
result["enable_password"] = all_text(parse.find_objects(r"^enable password"))

# ── Usernames ─────────────────────────────────────────────────────────────────
result["usernames"] = all_text(parse.find_objects(r"^username "))

# ── Service ───────────────────────────────────────────────────────────────────
result["service"] = all_text(parse.find_objects(r"^service "))

# ── Clock ─────────────────────────────────────────────────────────────────────
result["clock"] = {
    "timezone":    all_text(parse.find_objects(r"^clock timezone")),
    "summer_time": all_text(parse.find_objects(r"^clock summer-time")),
}

# ── IP global ─────────────────────────────────────────────────────────────────
result["ip_routing"]       = bool(parse.find_objects(r"^ip routing$"))
result["ip_default_gateway"] = first(parse.find_objects(r"^ip default-gateway\s"), "ip default-gateway")
result["ip_classless"]     = bool(parse.find_objects(r"^ip classless"))
result["ip_cef"]           = bool(parse.find_objects(r"^ip cef"))
result["ip_domain"]        = all_text(parse.find_objects(r"^ip domain"))
result["ip_name_server"]   = all_text(parse.find_objects(r"^ip name-server"), "ip name-server")
result["ip_tcp_mss"]       = first(parse.find_objects(r"^ip tcp adjust-mss"), "ip tcp adjust-mss")
result["ip_source_route"]  = not bool(parse.find_objects(r"^no ip source-route"))

# ── HTTP server ───────────────────────────────────────────────────────────────
result["http"] = {
    "server":         bool(parse.find_objects(r"^ip http server$")),
    "secure_server":  bool(parse.find_objects(r"^ip http secure-server$")),
    "other":          all_text(parse.find_objects(r"^ip http ")),
}

# ── IPv6 ──────────────────────────────────────────────────────────────────────
result["ipv6"] = {
    "unicast_routing": bool(parse.find_objects(r"^ipv6 unicast-routing")),
    "other":           all_text(parse.find_objects(r"^ipv6 ")),
}

# ── CDP / LLDP (global) ───────────────────────────────────────────────────────
result["cdp"] = {
    "enabled":   not bool(parse.find_objects(r"^no cdp run")),
    "timer":     first(parse.find_objects(r"^cdp timer"), "cdp timer"),
    "holdtime":  first(parse.find_objects(r"^cdp holdtime"), "cdp holdtime"),
}
result["lldp"] = {
    "enabled":   bool(parse.find_objects(r"^lldp run")),
    "timer":     first(parse.find_objects(r"^lldp timer"), "lldp timer"),
    "holdtime":  first(parse.find_objects(r"^lldp holdtime"), "lldp holdtime"),
    "reinit":    first(parse.find_objects(r"^lldp reinit"), "lldp reinit"),
}

# ── Spanning tree (global) ────────────────────────────────────────────────────
stp_vlan_priority = {}
for o in parse.find_objects(r"^spanning-tree vlan .* priority"):
    m = re.match(r"spanning-tree vlan (\S+) priority (\d+)", o.text.strip())
    if m:
        stp_vlan_priority[m.group(1)] = m.group(2)

result["spanning_tree"] = {
    "mode":              first(parse.find_objects(r"^spanning-tree mode"), "spanning-tree mode"),
    "portfast_default":  bool(parse.find_objects(r"^spanning-tree portfast default")),
    "bpduguard_default": bool(parse.find_objects(r"^spanning-tree portfast bpduguard default")),
    "loopguard_default": bool(parse.find_objects(r"^spanning-tree loopguard default")),
    "extend_system_id":  bool(parse.find_objects(r"^spanning-tree extend system-id")),
    "vlan_priority":     stp_vlan_priority,
    "other":             all_text(parse.find_objects(r"^spanning-tree (?!vlan .* priority|mode|portfast|loopguard|extend)")),
}

# ── VTP ───────────────────────────────────────────────────────────────────────
result["vtp"] = {
    "mode":    first(parse.find_objects(r"^vtp mode"), "vtp mode"),
    "domain":  first(parse.find_objects(r"^vtp domain"), "vtp domain"),
    "version": first(parse.find_objects(r"^vtp version"), "vtp version"),
    "password":first(parse.find_objects(r"^vtp password"), "vtp password"),
}

# ── VLANs ─────────────────────────────────────────────────────────────────────
vlans = {}
for vlan in parse.find_objects(r"^vlan \d"):
    vid = vlan.text.split()[-1]
    name_child = vlan.find_child_objects(r"^\s+name")
    state_child = vlan.find_child_objects(r"^\s+state")
    vlans[vid] = {
        "name":  first(name_child, "name") if name_child else "",
        "state": first(state_child, "state") if state_child else "active",
    }
result["vlans"] = vlans

# ── Port-channel load-balance ─────────────────────────────────────────────────
result["port_channel_load_balance"] = first(
    parse.find_objects(r"^port-channel load-balance"), "port-channel load-balance"
)

# ── Error-disable ─────────────────────────────────────────────────────────────
result["errdisable"] = {
    "recovery":  all_text(parse.find_objects(r"^errdisable recovery")),
    "detect":    all_text(parse.find_objects(r"^errdisable detect")),
}

# ── MAC address-table ─────────────────────────────────────────────────────────
result["mac_address_table"] = all_text(parse.find_objects(r"^mac address-table"))

# ── 802.1X / dot1x (global) ───────────────────────────────────────────────────
result["dot1x"] = {
    "system_auth_control": bool(parse.find_objects(r"^dot1x system-auth-control")),
    "other":               all_text(parse.find_objects(r"^dot1x ")),
}
result["authentication"] = all_text(parse.find_objects(r"^authentication "))
result["mab"]            = all_text(parse.find_objects(r"^mab "))

# ── DHCP (global) ─────────────────────────────────────────────────────────────
dhcp_pools = {}
for pool in parse.find_objects(r"^ip dhcp pool"):
    pool_name = " ".join(pool.text.split()[3:])
    dhcp_pools[pool_name] = parse_block(pool)

result["dhcp"] = {
    "excluded":        all_text(parse.find_objects(r"^ip dhcp excluded-address"), "ip dhcp excluded-address"),
    "pools":           dhcp_pools,
    "snooping_vlans":  all_text(parse.find_objects(r"^ip dhcp snooping vlan"), "ip dhcp snooping vlan"),
    "snooping":        bool(parse.find_objects(r"^ip dhcp snooping$")),
    "snooping_other":  all_text(parse.find_objects(r"^ip dhcp snooping (?!vlan)")),
    "relay":           all_text(parse.find_objects(r"^ip dhcp relay")),
    "other":           all_text(parse.find_objects(r"^ip dhcp (?!excluded|pool|snooping|relay)")),
}

# ── ARP inspection (DAI) ──────────────────────────────────────────────────────
result["arp_inspection"] = {
    "vlans":    all_text(parse.find_objects(r"^ip arp inspection vlan"), "ip arp inspection vlan"),
    "validate": all_text(parse.find_objects(r"^ip arp inspection validate")),
    "other":    all_text(parse.find_objects(r"^ip arp inspection (?!vlan|validate)")),
}

# ── ACLs ──────────────────────────────────────────────────────────────────────
acls = {}
for acl in parse.find_objects(r"^ip access-list"):
    acl_name = " ".join(acl.text.split()[2:])
    acls[acl_name] = parse_block(acl)
for acl in parse.find_objects(r"^access-list "):
    parts = acl.text.split()
    key = f"std-{parts[1]}" if len(parts) > 1 else "unknown"
    acls.setdefault(key, []).append(acl.text.strip())
result["acls"] = acls

# ── MAC ACLs ──────────────────────────────────────────────────────────────────
mac_acls = {}
for acl in parse.find_objects(r"^mac access-list"):
    acl_name = " ".join(acl.text.split()[3:])
    mac_acls[acl_name] = parse_block(acl)
result["mac_acls"] = mac_acls

# ── Prefix lists ──────────────────────────────────────────────────────────────
result["prefix_lists"] = all_text(parse.find_objects(r"^ip prefix-list"))

# ── Route maps ────────────────────────────────────────────────────────────────
route_maps = {}
for rm in parse.find_objects(r"^route-map "):
    key = rm.text.strip()
    route_maps[key] = parse_block(rm)
result["route_maps"] = route_maps

# ── QoS: class-map / policy-map / table-map ───────────────────────────────────
class_maps = {}
for cm in parse.find_objects(r"^class-map"):
    key = cm.text.strip()
    class_maps[key] = parse_block(cm)

policy_maps = {}
for pm in parse.find_objects(r"^policy-map"):
    pm_name = pm.text.strip()
    classes = {}
    for cls in pm.children:
        if cls.text.strip().startswith("class "):
            classes[cls.text.strip()] = [c.text.strip() for c in cls.children]
    policy_maps[pm_name] = classes

result["qos"] = {
    "class_maps":  class_maps,
    "policy_maps": policy_maps,
    "table_maps":  all_text(parse.find_objects(r"^table-map")),
    "global":      all_text(parse.find_objects(r"^mls qos|^qos")),
}

# ── SNMP ──────────────────────────────────────────────────────────────────────
snmp_communities, snmp_hosts, snmp_traps, snmp_other = [], [], [], []
for o in parse.find_objects(r"^snmp-server"):
    line = o.text.strip()
    if "community" in line:
        snmp_communities.append(line.replace("snmp-server community ", "", 1))
    elif line.startswith("snmp-server host"):
        snmp_hosts.append(line.replace("snmp-server host ", "", 1))
    elif "trap" in line or "enable" in line:
        snmp_traps.append(line)
    else:
        snmp_other.append(line)

result["snmp"] = {
    "communities": snmp_communities,
    "hosts":       snmp_hosts,
    "location":    first(parse.find_objects(r"^snmp-server location"), "snmp-server location"),
    "contact":     first(parse.find_objects(r"^snmp-server contact"), "snmp-server contact"),
    "chassis_id":  first(parse.find_objects(r"^snmp-server chassis-id"), "snmp-server chassis-id"),
    "traps":       snmp_traps,
    "other":       snmp_other,
}

# ── NTP ───────────────────────────────────────────────────────────────────────
result["ntp"] = {
    "servers":        all_text(parse.find_objects(r"^ntp server"), "ntp server"),
    "source":         first(parse.find_objects(r"^ntp source"), "ntp source"),
    "authenticate":   bool(parse.find_objects(r"^ntp authenticate")),
    "trusted_keys":   all_text(parse.find_objects(r"^ntp trusted-key"), "ntp trusted-key"),
    "other":          all_text(parse.find_objects(r"^ntp (?!server|source|authenticate|trusted)")),
}

# ── Logging ───────────────────────────────────────────────────────────────────
result["logging"] = {
    "hosts":            all_text(parse.find_objects(r"^logging host"), "logging host"),
    "buffered":         first(parse.find_objects(r"^logging buffered"), "logging buffered"),
    "console":          first(parse.find_objects(r"^logging console"), "logging console"),
    "monitor":          first(parse.find_objects(r"^logging monitor"), "logging monitor"),
    "trap":             first(parse.find_objects(r"^logging trap"), "logging trap"),
    "facility":         first(parse.find_objects(r"^logging facility"), "logging facility"),
    "source_interface": first(parse.find_objects(r"^logging source-interface"), "logging source-interface"),
    "origin_id":        first(parse.find_objects(r"^logging origin-id"), "logging origin-id"),
    "other":            all_text(parse.find_objects(r"^logging (?!host|buffered|console|monitor|trap|facility|source|origin)")),
}

# ── AAA ───────────────────────────────────────────────────────────────────────
result["aaa"]    = all_text(parse.find_objects(r"^aaa "))
result["radius"] = {
    "servers":  all_text(parse.find_objects(r"^radius server|^radius-server")),
    "source":   first(parse.find_objects(r"^ip radius source-interface"), "ip radius source-interface"),
}
result["tacacs"] = {
    "servers": all_text(parse.find_objects(r"^tacacs server|^tacacs-server")),
    "source":  first(parse.find_objects(r"^ip tacacs source-interface"), "ip tacacs source-interface"),
}

# ── SSH / Crypto ──────────────────────────────────────────────────────────────
result["ssh"] = {
    "version":        first(parse.find_objects(r"^ip ssh version"), "ip ssh version"),
    "timeout":        first(parse.find_objects(r"^ip ssh time-out"), "ip ssh time-out"),
    "auth_retries":   first(parse.find_objects(r"^ip ssh authentication-retries"), "ip ssh authentication-retries"),
    "source_interface": first(parse.find_objects(r"^ip ssh source-interface"), "ip ssh source-interface"),
    "other":          all_text(parse.find_objects(r"^ip ssh (?!version|time-out|authentication|source)")),
}
result["crypto"] = all_text(parse.find_objects(r"^crypto "))

# ── Banners ───────────────────────────────────────────────────────────────────
result["banners"] = all_text(parse.find_objects(r"^banner "))

# ── Line configs ──────────────────────────────────────────────────────────────
lines_cfg = {}
for line_obj in parse.find_objects(r"^line "):
    lines_cfg[line_obj.text.strip()] = parse_block(line_obj)
result["lines"] = lines_cfg

# ── Routing ───────────────────────────────────────────────────────────────────
routing = {}

for ospf_block in parse.find_objects(r"^router ospf"):
    pid = ospf_block.text.split()[-1]
    routing.setdefault("ospf", {})[pid] = {
        "router_id":          first(ospf_block.find_child_objects(r"^\s+router-id"), "router-id"),
        "networks":           all_text(ospf_block.find_child_objects(r"^\s+network")),
        "passive_default":    bool(ospf_block.find_child_objects(r"^\s+passive-interface default")),
        "passive_interfaces": all_text(ospf_block.find_child_objects(r"^\s+passive-interface (?!default)"), "passive-interface"),
        "redistribute":       all_text(ospf_block.find_child_objects(r"^\s+redistribute")),
        "default_info":       first(ospf_block.find_child_objects(r"^\s+default-information")),
        "area":               all_text(ospf_block.find_child_objects(r"^\s+area")),
        "other":              all_text(ospf_block.find_child_objects(r"^\s+(?!router-id|network|passive|redistribute|default-information|area)")),
    }

for eigrp_block in parse.find_objects(r"^router eigrp"):
    asn = eigrp_block.text.split()[-1]
    routing.setdefault("eigrp", {})[asn] = {
        "networks":           all_text(eigrp_block.find_child_objects(r"^\s+network")),
        "passive_default":    bool(eigrp_block.find_child_objects(r"^\s+passive-interface default")),
        "passive_interfaces": all_text(eigrp_block.find_child_objects(r"^\s+passive-interface (?!default)"), "passive-interface"),
        "redistribute":       all_text(eigrp_block.find_child_objects(r"^\s+redistribute")),
        "variance":           first(eigrp_block.find_child_objects(r"^\s+variance"), "variance"),
        "auto_summary":       not bool(eigrp_block.find_child_objects(r"^\s+no auto-summary")),
        "other":              all_text(eigrp_block.find_child_objects(r"^\s+(?!network|passive|redistribute|variance|auto-summary)")),
    }

for bgp_block in parse.find_objects(r"^router bgp"):
    asn = bgp_block.text.split()[-1]
    routing.setdefault("bgp", {})[asn] = {
        "router_id":   first(bgp_block.find_child_objects(r"^\s+bgp router-id"), "bgp router-id"),
        "neighbors":   all_text(bgp_block.find_child_objects(r"^\s+neighbor")),
        "networks":    all_text(bgp_block.find_child_objects(r"^\s+network")),
        "redistribute":all_text(bgp_block.find_child_objects(r"^\s+redistribute")),
        "other":       all_text(bgp_block.find_child_objects(r"^\s+(?!bgp router-id|neighbor|network|redistribute)")),
    }

for isis_block in parse.find_objects(r"^router isis"):
    tag = " ".join(isis_block.text.split()[2:])
    routing.setdefault("isis", {})[tag or "default"] = {
        "net":           all_text(isis_block.find_child_objects(r"^\s+net")),
        "is_type":       first(isis_block.find_child_objects(r"^\s+is-type"), "is-type"),
        "passive":       all_text(isis_block.find_child_objects(r"^\s+passive-interface")),
        "redistribute":  all_text(isis_block.find_child_objects(r"^\s+redistribute")),
        "other":         all_text(isis_block.find_child_objects(r"^\s+(?!net|is-type|passive|redistribute)")),
    }

routing["static"]      = all_text(parse.find_objects(r"^ip route "))
routing["static_ipv6"] = all_text(parse.find_objects(r"^ipv6 route "))

result["routing"] = routing

# ── IP SLA ────────────────────────────────────────────────────────────────────
sla = {}
for sla_block in parse.find_objects(r"^ip sla \d"):
    sla_id = sla_block.text.split()[-1]
    sla[sla_id] = parse_block(sla_block)
result["ip_sla"] = {
    "probes":    sla,
    "schedules": all_text(parse.find_objects(r"^ip sla schedule")),
}

# ── Track ─────────────────────────────────────────────────────────────────────
track = {}
for t in parse.find_objects(r"^track \d"):
    tid = t.text.split()[1]
    track[tid] = parse_block(t)
result["track"] = track

# ── Multicast ─────────────────────────────────────────────────────────────────
result["multicast"] = {
    "routing":  bool(parse.find_objects(r"^ip multicast-routing")),
    "pim":      all_text(parse.find_objects(r"^ip pim")),
    "other":    all_text(parse.find_objects(r"^ip multicast (?!routing)")),
}

# ── NetFlow ───────────────────────────────────────────────────────────────────
flow_records, flow_exporters, flow_monitors = {}, {}, {}
for fr in parse.find_objects(r"^flow record"):
    flow_records[fr.text.strip()] = parse_block(fr)
for fe in parse.find_objects(r"^flow exporter"):
    flow_exporters[fe.text.strip()] = parse_block(fe)
for fm in parse.find_objects(r"^flow monitor"):
    flow_monitors[fm.text.strip()] = parse_block(fm)
result["netflow"] = {
    "records":   flow_records,
    "exporters": flow_exporters,
    "monitors":  flow_monitors,
    "legacy":    all_text(parse.find_objects(r"^ip flow-export")),
}

# ── SPAN / RSPAN (monitor session) ───────────────────────────────────────────
result["monitor_sessions"] = all_text(parse.find_objects(r"^monitor session"))

# ── EEM ───────────────────────────────────────────────────────────────────────
eem = {}
for applet in parse.find_objects(r"^event manager applet"):
    name = " ".join(applet.text.split()[3:])
    eem[name] = parse_block(applet)
result["eem"] = eem

# ── Object-groups ─────────────────────────────────────────────────────────────
obj_groups = {}
for og in parse.find_objects(r"^object-group"):
    key = og.text.strip()
    obj_groups[key] = parse_block(og)
result["object_groups"] = obj_groups

# ── Archive ───────────────────────────────────────────────────────────────────
archive_blocks = parse.find_objects(r"^archive")
result["archive"] = parse_block(archive_blocks[0]) if archive_blocks else []

# ── Redundancy ────────────────────────────────────────────────────────────────
redundancy_blocks = parse.find_objects(r"^redundancy")
result["redundancy"] = parse_block(redundancy_blocks[0]) if redundancy_blocks else []

# ── Stacking (switch provision) ───────────────────────────────────────────────
result["stacking"] = all_text(parse.find_objects(r"^switch \d+ provision|^stackwise-virtual"))

# ── Platform ──────────────────────────────────────────────────────────────────
result["platform"] = all_text(parse.find_objects(r"^platform "))

# ── Alias ─────────────────────────────────────────────────────────────────────
result["alias"] = all_text(parse.find_objects(r"^alias "))

# ── Privilege ─────────────────────────────────────────────────────────────────
result["privilege"] = all_text(parse.find_objects(r"^privilege "))

# ── Interfaces ────────────────────────────────────────────────────────────────
interfaces = {}

for intf in parse.find_objects(r"^interface"):
    name = intf.text.split(None, 1)[1] if " " in intf.text else intf.text

    def fc(pattern: str) -> str:
        m = intf.find_child_objects(pattern)
        return m[0].text.strip() if m else ""

    def fca(pattern: str) -> list:
        return [c.text.strip() for c in intf.find_child_objects(pattern)]

    def strip_kw(text: str, kw: str) -> str:
        return text[len(kw):].strip() if text.startswith(kw) else text

    # Basic
    desc     = fc(r"^\s+description")
    shutdown = bool(intf.find_child_objects(r"^\s+shutdown"))

    # Switchport
    sw_mode       = fc(r"^\s+switchport mode")
    access_vlan   = fc(r"^\s+switchport access vlan")
    trunk_vlans   = fc(r"^\s+switchport trunk allowed vlan")
    native_vlan   = fc(r"^\s+switchport trunk native vlan")
    voice_vlan    = fc(r"^\s+switchport voice vlan")
    nonegotiate   = bool(intf.find_child_objects(r"^\s+switchport nonegotiate"))
    sw_protected  = bool(intf.find_child_objects(r"^\s+switchport protected"))
    no_switchport = bool(intf.find_child_objects(r"^\s+no switchport"))

    # Port security
    port_security = fca(r"^\s+switchport port-security")

    # Layer 3
    ip_addr      = fc(r"^\s+ip address")
    ip_helpers   = fca(r"^\s+ip helper-address")
    ip_access_in = fc(r"^\s+ip access-group .* in")
    ip_access_out= fc(r"^\s+ip access-group .* out")
    ip_verify    = fc(r"^\s+ip verify source")
    no_proxy_arp = bool(intf.find_child_objects(r"^\s+no ip proxy-arp"))
    no_redirects = bool(intf.find_child_objects(r"^\s+no ip redirects"))
    no_unreachables = bool(intf.find_child_objects(r"^\s+no ip unreachables"))
    encapsulation = fc(r"^\s+encapsulation")
    mtu          = fc(r"^\s+mtu")
    keepalive    = fc(r"^\s+keepalive")
    load_interval= fc(r"^\s+load-interval")

    # DHCP snooping (per interface)
    dhcp_snoop_trust = bool(intf.find_child_objects(r"^\s+ip dhcp snooping trust"))
    dhcp_snoop_rate  = fc(r"^\s+ip dhcp snooping limit rate")

    # ARP inspection (per interface)
    arp_trust   = bool(intf.find_child_objects(r"^\s+ip arp inspection trust"))
    arp_rate    = fc(r"^\s+ip arp inspection limit rate")

    # Spanning tree
    portfast         = bool(intf.find_child_objects(r"^\s+spanning-tree portfast"))
    bpduguard        = fc(r"^\s+spanning-tree bpduguard")
    bpdufilter       = fc(r"^\s+spanning-tree bpdufilter")
    stp_cost         = fc(r"^\s+spanning-tree cost")
    stp_port_priority= fc(r"^\s+spanning-tree port-priority")
    stp_guard        = fc(r"^\s+spanning-tree guard")
    stp_link_type    = fc(r"^\s+spanning-tree link-type")

    # Storm control
    storm_bcast  = fc(r"^\s+storm-control broadcast")
    storm_mcast  = fc(r"^\s+storm-control multicast")
    storm_ucast  = fc(r"^\s+storm-control unicast")
    storm_action = fc(r"^\s+storm-control action")

    # PoE
    power_inline = fc(r"^\s+power inline")

    # EtherChannel
    channel_group = fc(r"^\s+channel-group")

    # Speed / duplex
    speed  = fc(r"^\s+speed")
    duplex = fc(r"^\s+duplex")

    # CDP / LLDP per interface
    cdp_intf  = not bool(intf.find_child_objects(r"^\s+no cdp enable"))
    lldp_tx   = not bool(intf.find_child_objects(r"^\s+no lldp transmit"))
    lldp_rx   = not bool(intf.find_child_objects(r"^\s+no lldp receive"))

    # Routing protocols (per interface)
    ospf_intf  = fca(r"^\s+ip ospf")
    eigrp_intf = fca(r"^\s+ip hello-interval eigrp|^\s+ip hold-time eigrp|^\s+ip bandwidth-percent eigrp|^\s+ip summary-address eigrp")
    isis_intf  = fca(r"^\s+ip router isis|^\s+isis ")

    # QoS
    service_policy_in  = fc(r"^\s+service-policy input")
    service_policy_out = fc(r"^\s+service-policy output")
    auto_qos           = fc(r"^\s+auto qos")

    # 802.1X
    dot1x_intf = fca(r"^\s+dot1x|^\s+authentication|^\s+mab")

    # NetFlow
    flow_monitor_intf = fca(r"^\s+ip flow|^\s+ip nflow")

    # Carrier delay
    carrier_delay = fc(r"^\s+carrier-delay")

    # TCP MSS
    tcp_mss = fc(r"^\s+ip tcp adjust-mss")

    intf_data = {k: v for k, v in {
        # Basic
        "description":         strip_kw(desc, "description"),
        "shutdown":            shutdown,
        "no_switchport":       no_switchport,
        "encapsulation":       strip_kw(encapsulation, "encapsulation"),
        "mtu":                 strip_kw(mtu, "mtu"),
        "keepalive":           strip_kw(keepalive, "keepalive"),
        "load_interval":       strip_kw(load_interval, "load-interval"),
        "carrier_delay":       strip_kw(carrier_delay, "carrier-delay"),
        "speed":               strip_kw(speed, "speed"),
        "duplex":              strip_kw(duplex, "duplex"),
        # Switchport
        "switchport_mode":         strip_kw(sw_mode, "switchport mode"),
        "switchport_nonegotiate":  nonegotiate,
        "switchport_protected":    sw_protected,
        "access_vlan":             strip_kw(access_vlan, "switchport access vlan"),
        "trunk_allowed_vlans":     strip_kw(trunk_vlans, "switchport trunk allowed vlan"),
        "native_vlan":             strip_kw(native_vlan, "switchport trunk native vlan"),
        "voice_vlan":              strip_kw(voice_vlan, "switchport voice vlan"),
        "port_security":           port_security,
        # Layer 3
        "ip_address":          strip_kw(ip_addr, "ip address"),
        "ip_helpers":          [strip_kw(h, "ip helper-address") for h in ip_helpers],
        "ip_access_group_in":  strip_kw(ip_access_in, "ip access-group").replace(" in", ""),
        "ip_access_group_out": strip_kw(ip_access_out, "ip access-group").replace(" out", ""),
        "ip_verify_source":    strip_kw(ip_verify, "ip verify source"),
        "no_ip_proxy_arp":     no_proxy_arp,
        "no_ip_redirects":     no_redirects,
        "no_ip_unreachables":  no_unreachables,
        "tcp_mss":             strip_kw(tcp_mss, "ip tcp adjust-mss"),
        # DHCP snooping
        "dhcp_snooping_trust": dhcp_snoop_trust,
        "dhcp_snooping_rate":  strip_kw(dhcp_snoop_rate, "ip dhcp snooping limit rate"),
        # ARP inspection
        "arp_inspection_trust":dhcp_snoop_trust,
        "arp_inspection_rate": strip_kw(arp_rate, "ip arp inspection limit rate"),
        # Spanning tree
        "portfast":            portfast,
        "bpduguard":           strip_kw(bpduguard, "spanning-tree bpduguard"),
        "bpdufilter":          strip_kw(bpdufilter, "spanning-tree bpdufilter"),
        "stp_cost":            strip_kw(stp_cost, "spanning-tree cost"),
        "stp_port_priority":   strip_kw(stp_port_priority, "spanning-tree port-priority"),
        "stp_guard":           strip_kw(stp_guard, "spanning-tree guard"),
        "stp_link_type":       strip_kw(stp_link_type, "spanning-tree link-type"),
        # Storm control
        "storm_control_broadcast": strip_kw(storm_bcast, "storm-control broadcast"),
        "storm_control_multicast": strip_kw(storm_mcast, "storm-control multicast"),
        "storm_control_unicast":   strip_kw(storm_ucast, "storm-control unicast"),
        "storm_control_action":    strip_kw(storm_action, "storm-control action"),
        # PoE
        "power_inline":        strip_kw(power_inline, "power inline"),
        # EtherChannel
        "channel_group":       strip_kw(channel_group, "channel-group"),
        # CDP / LLDP
        "cdp_enabled":         cdp_intf,
        "lldp_transmit":       lldp_tx,
        "lldp_receive":        lldp_rx,
        # Routing
        "ospf":                ospf_intf,
        "eigrp":               eigrp_intf,
        "isis":                isis_intf,
        # QoS
        "service_policy_in":   strip_kw(service_policy_in, "service-policy input"),
        "service_policy_out":  strip_kw(service_policy_out, "service-policy output"),
        "auto_qos":            strip_kw(auto_qos, "auto qos"),
        # 802.1X
        "dot1x":               dot1x_intf,
        # NetFlow
        "flow_monitor":        flow_monitor_intf,
    }.items() if v not in ("", [], False)}

    interfaces[name] = intf_data

result["interfaces"] = interfaces

# ─────────────────────────────────────────────────────────────────────────────
# Done
# ─────────────────────────────────────────────────────────────────────────────
log("Parse complete.")
print(json.dumps(result, indent=2, default=str))
