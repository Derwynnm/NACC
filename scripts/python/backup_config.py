from netmiko import ConnectHandler
from dotenv import load_dotenv
from pathlib import Path
import os
import sys
import requests
import base64

env_path = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(env_path)

username = os.getenv('NETWORK_USERNAME')
password = os.getenv('NETWORK_PASSWORD')
secret = os.getenv('NETWORK_SECRET')
netbox_url = os.getenv('NETBOX_URL', '').rstrip('/')
netbox_token = os.getenv('NETBOX_TOKEN', '')
gitea_url = os.getenv('GITEA_URL', '').rstrip('/')
gitea_token = os.getenv('GITEA_TOKEN', '')
gitea_repo = os.getenv('GITEA_BACKUP_REPO', 'RISD/network-configs-backup')

host_ip = sys.argv[1]

# --- Resolve facility_id and device_name ---
# Backend passes these as argv[2] and argv[3] when calling via automation route.
# Falls back to a NetBox IPAM lookup when the script is run directly.
if len(sys.argv) >= 4:
    facility_id = sys.argv[2]
    device_name = sys.argv[3]
else:
    nb_headers = {
        'Authorization': f'Token {netbox_token}',
        'Content-Type': 'application/json',
    }
    resp = requests.get(
        f'{netbox_url}/api/ipam/ip-addresses/',
        headers=nb_headers,
        params={'q': host_ip},
    )
    resp.raise_for_status()
    results = resp.json().get('results', [])
    if results:
        assigned = results[0].get('assigned_object') or {}
        device_obj = assigned.get('device') or {}
        device_name = device_obj.get('name', host_ip)
        device_id = device_obj.get('id')
        if device_id:
            dev_resp = requests.get(
                f'{netbox_url}/api/dcim/devices/{device_id}/',
                headers=nb_headers,
            )
            dev_resp.raise_for_status()
            site = dev_resp.json().get('site') or {}
            facility_id = site.get('facility') or site.get('slug') or 'unknown'
        else:
            facility_id = 'unknown'
    else:
        device_name = host_ip
        facility_id = 'unknown'

# --- SSH to device and pull running config ---
device = {
    'device_type': 'cisco_ios',
    'host': host_ip,
    'username': username,
    'password': password,
    'secret': secret,
}

with ConnectHandler(**device) as conn:
    conn.enable()
    output = conn.send_command('show running-config')

# --- Push config to Gitea via Contents API ---
# File path inside repo: {facility_id}/{device_name}.cfg
file_path = f'{facility_id}/{device_name}.cfg'
api_url = f'{gitea_url}/api/v1/repos/{gitea_repo}/contents/{file_path}'
headers = {
    'Authorization': f'token {gitea_token}',
    'Content-Type': 'application/json',
}

# Fetch existing file SHA (required by Gitea to update an existing file)
get_resp = requests.get(api_url, headers=headers)
print(f"[backup] GET {api_url} → {get_resp.status_code}", file=sys.stderr)
if get_resp.status_code == 200:
    sha = get_resp.json().get('sha')
    print(f"[backup] File exists, sha={sha}", file=sys.stderr)
elif get_resp.status_code == 404:
    sha = None
    print(f"[backup] File does not exist, will create", file=sys.stderr)
else:
    print(f"[backup] GET failed {get_resp.status_code}: {get_resp.text}", file=sys.stderr)
    sys.exit(1)

payload = {
    'message': f'Backup: {device_name} running-config',
    'content': base64.b64encode(output.encode()).decode(),
}
if sha:
    payload['sha'] = sha

if sha:
    resp = requests.put(api_url, headers=headers, json=payload)
else:
    resp = requests.post(api_url, headers=headers, json=payload)
if not resp.ok:
    print(f"[backup] Gitea {'PUT' if sha else 'POST'} failed {resp.status_code}: {resp.text}", file=sys.stderr)
    sys.exit(1)

action = 'Updated' if sha else 'Created'
print(f'{action} {gitea_repo}/{file_path}')
