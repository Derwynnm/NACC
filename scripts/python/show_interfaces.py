from netmiko import ConnectHandler
from dotenv import load_dotenv
from pathlib import Path
import os
import sys

env_path = Path(__file__).resolve().parents[2] / ".env"
if os.getenv('NACC_MANAGED_CHILD') != 'true':
    load_dotenv(env_path)

username = os.getenv('NETWORK_USERNAME')
password = os.getenv('NETWORK_PASSWORD')
secret = os.getenv('NETWORK_SECRET')

device = {
    'device_type' : 'cisco_ios',
    'host' : sys.argv[1],
    'username' : username,
    'password' : password,
    'secret' : secret,
}

with ConnectHandler(**device) as conn:
    conn.enable()
    commands = [
        'show ip interface brief',
        'show interfaces status'
    ]
    for cmd in commands:
        output = conn.send_command(cmd)
        
        print(output)
