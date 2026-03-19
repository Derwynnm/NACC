# NACC — Network Automation Control Center

A full-stack web application for managing Cisco Catalyst 9300/9200 switches across multiple sites. Provides device visibility via NetBox, real-time monitoring via SolarWinds, and network automation — all from a single pane of glass.

## Features

- **Device Inventory** — Hierarchical site/device navigation with real-time status indicators sourced from NetBox; sites grouped by school category (High Schools, Middle Schools, Elementary Schools, Administration)
- **Monitoring Dashboard** — Device health metrics (CPU, memory, response time, packet loss), events, alerts, and syslog aggregation via SolarWinds
- **Site & Category Config Views** — Click any site or school category in the nav tree to open a device checklist + bulk config form; select all or individual devices
- **Comprehensive Configuration Push** — Push nearly every interface-level IOS command to one or more devices via Ansible `ios_config`; collapsible sections cover description/admin state, L2/L3 mode, Voice VLAN, STP, port security, PoE, Auto QoS, storm control, speed/duplex, EtherChannel, security hardening (DHCP snooping, ARP inspection, UDLD, CDP, LLDP), and advanced (MTU, IP helper, load interval); toggle `no` on any field for negation
- **Visual Interface Picker** — Two-step modal: pick a stack member (Switch 1, Switch 2…) → pick ports with checkboxes; supports range selection; device tab strip in bulk mode lets you browse any checked device's interfaces
- **Bulk Configuration Push** — Push the same interface config to every checked device in a site or category in parallel; per-device job status table with real-time polling
- **Restore from Backup** — Diff-based restore: compares the last two Gitea commits for a device's `.cfg`, generates inverse IOS commands, requires admin password before applying
- **Tabbed Show Output** — Structured tables for interfaces, VLANs, PoE, and a version card; raw fallback for unrecognized output; one tab per command type
- **Field Agent (Day 0)** — Console bridging system for provisioning switches before they have an IP; run `nacc-agent.py` on a field tech's laptop with a console cable, see the serial console in the browser, and push Day 0 configs over the pipe — complete session logs committed to Gitea for audit
- **Read-Only Automation** — Trigger Python show scripts and config backup from the UI with live output — SSH directly to devices via Netmiko
- **Real-Time Updates** — WebSocket-powered status changes pushed to the browser instantly
- **Configuration Backup** — Back up running configs to Gitea for version control
- **Authentication** — Session-based login with server-side credential proxying (no secrets in the browser)

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, Zustand, React Query |
| Backend | Express, TypeScript, Socket.io |
| Automation (read-only) | Python 3, Netmiko — show commands and config backup |
| Automation (writes) | Ansible `ios_config` — all configuration pushes and restores (idempotent) |
| Inventory | NetBox (source of truth) |
| Monitoring | SolarWinds (SWIS REST API) |
| Version Control | Gitea |

## Quick Start

### Prerequisites

- Node.js 20 LTS
- Python 3 with pip packages: `netmiko`, `python-dotenv`, `requests`
- Ansible with `cisco.ios` collection (`ansible-galaxy collection install cisco.ios`)
- Access to NetBox, SolarWinds, and Gitea instances

```bash
pip install netmiko python-dotenv requests
```

### Setup

```bash
git clone https://github.com/Derwynnm/NACC.git
cd NACC
cp .env.example .env
# Edit .env with your credentials and service URLs
```

**Windows:**
```bash
npm install
npm run dev
```

**Linux (native server or VirtualBox):**
```bash
chmod +x scripts/setup-linux.sh
./scripts/setup-linux.sh
./scripts/start-dev.sh
```

The app runs at:
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:3001`

## Environment Variables

Copy `.env.example` to `.env` and configure:

| Variable | Description |
|----------|------------|
| `APP_NAME` | Application display name |
| `API_PORT` | Backend server port (default: 3001) |
| `CORS_ORIGINS` | Comma-separated allowed origins |
| `NETBOX_URL` | NetBox server URL |
| `NETBOX_TOKEN` | NetBox API token |
| `SOLARWINDS_URL` | SolarWinds SWIS REST API URL (port 17778) |
| `SOLARWINDS_USERNAME` | SolarWinds username (DOMAIN\\user format) |
| `SOLARWINDS_PASSWORD` | SolarWinds password |
| `SOLARWINDS_VERIFY_SSL` | SSL verification (default: false) |
| `GITEA_URL` | Gitea server URL |
| `GITEA_TOKEN` | Gitea API token |
| `GITEA_BACKUP_REPO` | Gitea repo for config backups (format: `owner/repo`) |
| `ADMIN_PASSWORD` | Application login password (also used to authorize restore operations) |
| `PYTHON_SCRIPTS_PATH` | Absolute path to `scripts/python/` on the server |
| `BACKUP_MAX_WORKERS` | Parallel threads for Backup All (default: 20) |
| `NETWORK_USERNAME` | SSH username for network devices |
| `NETWORK_PASSWORD` | SSH password for network devices |
| `NETWORK_SECRET` | Enable secret for network devices |
| `ANSIBLE_PLAYBOOK_PATH` | Absolute path to `ansible/playbooks/` |
| `ANSIBLE_INVENTORY_PATH` | Absolute path to `ansible/inventory/netbox.yml` |

## API Endpoints

### Public
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/auth/login` | User login |
| POST | `/api/auth/logout` | User logout |
| GET | `/api/auth/me` | Current user info |
| GET | `/api/health` | Service health check |

### Protected (requires auth)
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/dashboard` | Aggregated dashboard data |
| GET | `/api/netbox/sites` | List all sites |
| GET | `/api/netbox/devices` | List all devices |
| GET | `/api/netbox/devices/:id` | Device details |
| GET | `/api/solarwinds/health/bulk` | All device health (cached) |
| GET | `/api/solarwinds/devices/:ip/health` | Device health by IP |
| GET | `/api/solarwinds/devices/:ip/logs` | Unified events + alerts + syslog |
| GET | `/api/solarwinds/devices/:ip/syslogs` | Syslog messages (Warning+) |
| GET | `/api/solarwinds/events/recent` | Recent events across inventory |
| GET | `/api/solarwinds/syslogs/recent` | Recent syslog across inventory |
| POST | `/api/automation/run` | Trigger show script (read-only) |
| GET | `/api/automation/jobs` | List automation jobs |
| GET | `/api/automation/jobs/:id` | Job status and output |
| GET | `/api/automation/playbooks` | List available scripts |
| POST | `/api/automation/backup/:id` | Backup device config to Gitea |
| POST | `/api/automation/backup-all` | Backup all devices in parallel |
| POST | `/api/automation/config-push` | Push interface config to one device |
| GET | `/api/automation/interfaces/:id` | Live interface list from device (cached 5 min) |
| POST | `/api/automation/config-push-bulk` | Push config to multiple devices in parallel |
| GET | `/api/automation/restore-preview/:id` | Diff between last two Gitea backups (read-only) |
| POST | `/api/automation/restore` | Apply inverse commands to restore previous config |
| GET | `/api/agent/sessions` | List active Field Agent sessions |
| POST | `/api/agent/sessions/:id/push` | Push config lines through an agent session's serial port |
| GET | `/api/agent/sessions/:id/log` | Replay buffered console output for a session |

## Field Agent

Allows provisioning a Cisco Catalyst switch over a USB-to-serial console cable before it has a network IP.

**Architecture:**
```
[Switch] --console-- [Field Tech Laptop: nacc-agent.py] --WebSocket--> [NACC Backend] <-- [Browser UI]
```

**Field tech setup (one-time):**
```bash
pip install -r scripts/python/requirements-agent.txt
```

**Run on site:**
```bash
python scripts/python/nacc-agent.py \
  --port /dev/ttyUSB0 \        # or COM3 on Windows
  --url https://nacc.example.org \
  --token <your-nacc-auth-token> \
  --tech "Technician Name"
```

Once connected, the tech's session appears in the **Field Agent** panel (click the `⚡ Field Agent` link at the bottom of the left nav). Engineers can type directly in the xterm.js terminal and push Day 0 config lines from the UI.

**Session logs** are automatically committed to Gitea at `field-agent-sessions/YYYY-MM-DD/<session-id>.log` when the agent disconnects.

## Automation Scripts

Python scripts are **read-only** — they run show commands and backup operations only. No configuration changes to devices. Scripts live in `scripts/python/` and SSH directly to devices using Netmiko. See [`scripts/python/README.md`](scripts/python/README.md) for the interface contract.

All configuration writes (config push, restore) go through Ansible `ios_config` for idempotency.

| Script | Command | Purpose |
|--------|---------|---------|
| `show_version.py` | `show_version` | Device model, uptime, software version |
| `show_interfaces.py` | `show_interfaces` | Interface status — also powers the Interface Picker modal |
| `show_vlan.py` | `show_vlan` | VLAN configuration |
| `show_running.py` | `show_running` | Current device configuration |
| `show_power_inline.py` | `show_power_inline` | PoE power status |
| `backup_config.py` | `backup_config` | Backup running config to Gitea via API |
| `backup_all.py` | `backup_all` | Bulk backup — all NetBox devices in parallel via `BACKUP_MAX_WORKERS` threads |
| `nacc-agent.py` | _(standalone)_ | Field Agent — bridges serial console to NACC backend over WebSocket |

## Project Structure

```
NACC/
├── backend/                    # Express API server
│   └── src/
│       ├── config/env.ts       # Environment config
│       ├── middleware/auth.ts   # Authentication
│       ├── routes/             # API route handlers
│       │   └── automation.ts   # Automation + job store (interfaces, bulk push, restore)
│       └── services/
│           ├── ansible.service.ts      # Ansible execution (config writes)
│           ├── gitea.service.ts        # Gitea REST client (history, diff, restore)
│           ├── netbox.service.ts       # NetBox REST API client
│           ├── python.service.ts       # Python script runner (read-only)
│           └── solarwinds.service.ts   # SolarWinds SWIS client
├── frontend/                   # React application
│   └── src/
│       ├── api/client.ts       # Axios client + React Query hooks
│       ├── components/
│       │   ├── agent/
│       │   │   ├── ConsoleTerminal.tsx  # xterm.js terminal wired to agent WebSocket
│       │   │   ├── AgentSessionList.tsx # Active session list with live session badges
│       │   │   └── FieldAgentPage.tsx  # Day 0 provisioning page (sessions + terminal + push)
│       │   ├── device/
│       │   │   ├── CommandTabs.tsx         # Tabbed structured show output
│       │   │   ├── configUtils.ts          # Shared ConfigForm + generateConfigLines()
│       │   │   ├── InterfaceConfigForm.tsx # Shared form UI (all sections, used by DeviceConfig + GroupConfigView)
│       │   │   ├── DeviceConfig.tsx        # Interface config form (single device)
│       │   │   ├── DeviceDetails.tsx       # Tab bar: Overview | Configuration | Restore
│       │   │   ├── DeviceActions.tsx       # Read-only show commands + backup buttons
│       │   │   ├── InterfacePicker.tsx     # Two-step interface selection modal
│       │   │   └── RestoreBackup.tsx       # Restore-from-backup tab
│       │   ├── site/
│       │   │   └── GroupConfigView.tsx  # Site/category bulk config push view
│       │   └── navigation/
│       │       └── SiteTree.tsx         # Clickable site + category nav tree
│       ├── hooks/useSocket.ts  # WebSocket connection (device status + agent events)
│       ├── store/uiStore.ts    # UI state (selectedDevice/Site/Category/FieldAgent)
│       └── types/              # TypeScript types
├── ansible/                    # Ansible playbooks (configuration writes)
│   ├── playbooks/
│   │   └── config_push.yml     # ios_config push — the only write playbook
│   ├── inventory/
│   └── group_vars/
├── scripts/
│   └── python/                 # Python show/backup scripts (read-only, Netmiko)
│       ├── nacc-agent.py           # Field Agent — console bridge (standalone)
│       └── requirements-agent.txt  # Agent dependencies (pyserial, python-socketio)
├── docker-compose.yml          # Docker Compose config
├── .env.example                # Environment template
└── ARCHITECTURE.md             # Detailed architecture docs
```

## Docker

```bash
docker-compose up               # Start frontend container
docker-compose down             # Stop services
```

## Development

```bash
npm run dev              # Start both backend and frontend
npm run backend:dev      # Backend only (port 3001)
npm run frontend:dev     # Frontend only (port 5173)
npm run build            # Production build
```

### Linux Deployment

The setup script auto-detects the filesystem type:
- **Native server (git clone)** — installs npm packages directly in the project directory, no extra steps needed
- **VirtualBox shared folder** — automatically bind-mounts `node_modules` to the VM's local disk to work around vboxsf I/O limitations. After a VM reboot, re-run `./scripts/start-dev.sh` (it handles remounting automatically)

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for detailed architecture documentation including data flow, service interactions, and design decisions.

## License

Private repository. All rights reserved.
