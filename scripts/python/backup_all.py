from concurrent.futures import ThreadPoolExecutor, as_completed
from netmiko import ConnectHandler
from dotenv import load_dotenv
from pathlib import Path
import os
import sys
import json
import requests
import base64
import threading
import time
import random

# --- Worker count: change here or set BACKUP_MAX_WORKERS in .env ---
# Controls how many SSH connections run in parallel.
MAX_WORKERS = int(os.getenv('BACKUP_MAX_WORKERS', 20))

# --- Gitea write concurrency: limits simultaneous commits to avoid ref lock conflicts ---
# Keep this low (3-5) even with high MAX_WORKERS.
GITEA_WRITE_CONCURRENCY = int(os.getenv('BACKUP_GITEA_CONCURRENT', 4))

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

# --- Load device list ---
# Backend passes a JSON file path as argv[1] containing [{ip, name, facility_id}, ...]
# This ensures only NACC's filtered inventory (access-switch + distribution-switch) is backed up.
# Falls back to querying NetBox directly when run standalone.
if len(sys.argv) >= 2 and os.path.isfile(sys.argv[1]):
    with open(sys.argv[1]) as f:
        devices = json.load(f)
    total = len(devices)
    print(f"Backing up {total} devices from NACC inventory ({MAX_WORKERS} workers, {GITEA_WRITE_CONCURRENCY} concurrent Gitea writes)", flush=True)
else:
    nb_headers = {
        'Authorization': f'Token {netbox_token}',
        'Content-Type': 'application/json',
    }
    nb_resp = requests.get(
        f'{netbox_url}/api/dcim/devices/',
        headers=nb_headers,
        params={'limit': 1000, 'status': 'active'},
    )
    nb_resp.raise_for_status()
    raw = nb_resp.json().get('results', [])
    devices = [
        {
            'ip': d['primary_ip4']['address'].split('/')[0],
            'name': d.get('name', 'unknown'),
            'facility_id': (d.get('site') or {}).get('facility') or (d.get('site') or {}).get('slug') or 'unknown',
        }
        for d in raw if d.get('primary_ip4')
    ]
    total = len(devices)
    print(f"Backing up {total} devices from NetBox ({MAX_WORKERS} workers, {GITEA_WRITE_CONCURRENCY} concurrent Gitea writes)", flush=True)

gitea_headers = {
    'Authorization': f'token {gitea_token}',
    'Content-Type': 'application/json',
}

lock = threading.Lock()
counter = [0]
failed_count = [0]
gitea_semaphore = threading.Semaphore(GITEA_WRITE_CONCURRENCY)


def backup_device(device):
    device_name = device.get('name', 'unknown')
    host_ip = device['ip']
    facility_id = device.get('facility_id', 'unknown')

    try:
        conn = ConnectHandler(
            device_type='cisco_ios',
            host=host_ip,
            username=username,
            password=password,
            secret=secret,
        )
        conn.enable()
        output = conn.send_command('show running-config')
        conn.disconnect()

        file_path = f'{facility_id}/{device_name}.cfg'
        api_url = f'{gitea_url}/api/v1/repos/{gitea_repo}/contents/{file_path}'

        # Semaphore limits concurrent Gitea writes to prevent ref lock conflicts
        # (PushRejected / PushOutOfDate) caused by too many parallel commits.
        with gitea_semaphore:
            max_retries = 6
            for attempt in range(max_retries):
                get_resp = requests.get(api_url, headers=gitea_headers)
                if get_resp.status_code == 200:
                    sha = get_resp.json().get('sha')
                elif get_resp.status_code == 404:
                    sha = None
                else:
                    raise Exception(f"Gitea GET failed {get_resp.status_code}: {get_resp.text}")

                payload = {
                    'message': f'Backup: {device_name} running-config',
                    'content': base64.b64encode(output.encode()).decode(),
                }
                if sha:
                    payload['sha'] = sha
                    resp = requests.put(api_url, headers=gitea_headers, json=payload)
                else:
                    resp = requests.post(api_url, headers=gitea_headers, json=payload)

                if resp.ok:
                    break

                if resp.status_code in (409, 500) and any(
                    kw in resp.text for kw in ('PushRejected', 'PushOutOfDate', 'cannot lock ref')
                ):
                    # Another commit landed first; back off and retry with a fresh SHA
                    wait = (2 ** attempt) * 0.3 + random.uniform(0, 0.5)
                    time.sleep(wait)
                    continue

                raise Exception(f"Gitea {'PUT' if sha else 'POST'} failed {resp.status_code}: {resp.text}")
            else:
                raise Exception(f"Gitea push failed after {max_retries} retries (ref conflict)")

        action = 'Updated' if sha else 'Created'
        return (True, device_name, host_ip, f"{action} {facility_id}/{device_name}.cfg")

    except Exception as e:
        return (False, device_name, host_ip, str(e))


with ThreadPoolExecutor(max_workers=MAX_WORKERS) as executor:
    futures = {executor.submit(backup_device, d): d for d in devices}
    for future in as_completed(futures):
        success, device_name, host_ip, message = future.result()
        with lock:
            counter[0] += 1
            n = counter[0]
            if not success:
                failed_count[0] += 1

        if success:
            print(f"[{n}/{total}] {device_name} ({host_ip}) → {message}", flush=True)
        else:
            print(f"[{n}/{total}] {device_name} ({host_ip}) → FAILED: {message}", flush=True)

succeeded = total - failed_count[0]
print(f"\nDone: {succeeded} succeeded, {failed_count[0]} failed.", flush=True)

if failed_count[0] > 0:
    sys.exit(1)
