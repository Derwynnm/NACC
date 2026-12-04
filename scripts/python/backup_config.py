from netmiko import ConnectHandler
from dotenv import load_dotenv
from pathlib import Path
import os
import sys
import requests
import base64
from urllib.parse import quote

env_path = Path(__file__).resolve().parents[2] / ".env"
if os.getenv('NACC_MANAGED_CHILD') != 'true':
    load_dotenv(env_path)

username = os.getenv('NETWORK_USERNAME')
password = os.getenv('NETWORK_PASSWORD')
secret = os.getenv('NETWORK_SECRET')
netbox_url = os.getenv('NETBOX_URL', '').rstrip('/')
netbox_token = os.getenv('NETBOX_TOKEN', '')
gitea_url = os.getenv('GITEA_URL', '').rstrip('/')
gitea_token = os.getenv('GITEA_TOKEN', '')
gitea_repo = os.getenv('GITEA_BACKUP_REPO', '')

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
        timeout=(4, 10),
        allow_redirects=False,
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
                timeout=(4, 10),
                allow_redirects=False,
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
    'conn_timeout': 10,
    'auth_timeout': 10,
    'banner_timeout': 10,
    'ssh_strict': True,
    'system_host_keys': not bool(os.getenv('NETWORK_SSH_KNOWN_HOSTS')),
    'alt_host_keys': bool(os.getenv('NETWORK_SSH_KNOWN_HOSTS')),
    'alt_key_file': os.getenv('NETWORK_SSH_KNOWN_HOSTS', ''),
}

with ConnectHandler(**device) as conn:
    conn.enable()
    output = conn.send_command('show running-config')

# --- Push config to Gitea via Contents API ---
# File path inside repo: {facility_id}/{device_name}.cfg
if not gitea_url or not gitea_repo or not gitea_token:
    sys.exit('Gitea backup is not configured')
if any(part.strip() in {'', '.', '..'} or '/' in part or '\\' in part for part in (facility_id, device_name)):
    sys.exit('Invalid backup destination')
file_path = f'{quote(facility_id, safe="")}/{quote(device_name, safe="")}.cfg'
api_url = f'{gitea_url}/api/v1/repos/{gitea_repo}/contents/{file_path}'
headers = {
    'Authorization': f'token {gitea_token}',
    'Content-Type': 'application/json',
}

# Update by SHA so simultaneous writers never silently overwrite a newer commit.
get_resp = requests.get(api_url, headers=headers, timeout=(4, 10), allow_redirects=False)
if get_resp.status_code == 200:
    sha = get_resp.json().get('sha')
    if not sha:
        sys.exit('Gitea did not return a backup revision')
elif get_resp.status_code == 404:
    sha = None
else:
    sys.exit('Gitea could not read backup metadata')

payload = {
    'message': f'Backup: {device_name} running-config',
    'content': base64.b64encode(output.encode()).decode(),
}
if sha:
    payload['sha'] = sha

write = requests.put if sha else requests.post
resp = write(api_url, headers=headers, json=payload, timeout=(4, 20), allow_redirects=False)
if not 200 <= resp.status_code < 300:
    sys.exit('Gitea backup write failed')
print('Gitea backup updated' if sha else 'Gitea backup created')
