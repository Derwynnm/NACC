# NACC — Network Automation Control Center

A full-stack web application for managing Cisco Catalyst 9300/9200 switches across multiple sites. Provides device visibility via NetBox, real-time monitoring via SolarWinds, and read-only network automation via Ansible — all from a single pane of glass.

## Features

- **Device Inventory** — Hierarchical site/device navigation with real-time status indicators sourced from NetBox
- **Monitoring Dashboard** — Device health metrics (CPU, memory, response time, packet loss), events, alerts, and syslog aggregation via SolarWinds
- **Network Automation** — Trigger read-only Ansible playbooks (show commands, config backup) from the UI with live output
- **Real-Time Updates** — WebSocket-powered status changes pushed to the browser instantly
- **Configuration Backup** — Back up running configs to Gitea for version control
- **Authentication** — Session-based login with server-side credential proxying (no secrets in the browser)

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, Zustand, React Query |
| Backend | Express, TypeScript, Socket.io |
| Automation | Ansible, cisco.ios collection |
| Inventory | NetBox (source of truth) |
| Monitoring | SolarWinds (SWIS REST API) |
| Version Control | Gitea |

## Quick Start

### Prerequisites

- Node.js 20 LTS
- Ansible with `cisco.ios` and `ansible.netcommon` collections (Linux only)
- Access to NetBox, SolarWinds, and Gitea instances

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

**Linux (Ubuntu/Debian):**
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
| `ADMIN_PASSWORD` | Application login password |
| `ANSIBLE_PLAYBOOK_PATH` | Absolute path to `ansible/playbooks/` |
| `ANSIBLE_INVENTORY_PATH` | Absolute path to `ansible/inventory/netbox.yml` |
| `NETWORK_USERNAME` | SSH username for network devices |
| `NETWORK_PASSWORD` | SSH password for network devices |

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
| POST | `/api/automation/run` | Trigger Ansible playbook |
| GET | `/api/automation/jobs` | List automation jobs |
| GET | `/api/automation/jobs/:id` | Job status and output |
| GET | `/api/automation/playbooks` | List available playbooks |
| POST | `/api/automation/backup/:id` | Backup device config |

## Ansible Playbooks

All playbooks are read-only — no configuration changes are made to devices.

| Playbook | Command | Purpose |
|----------|---------|---------|
| `show_version` | `show version` | Device model, uptime, software version |
| `show_interfaces` | `show ip interface brief` | Interface status and up/down counts |
| `show_vlan` | `show vlan brief` | VLAN configuration |
| `show_running` | `show running-config` | Current device configuration |
| `show_power_inline` | `show power inline` | PoE power status |
| `backup_config` | `show running-config` | Backup config to local file |

## Project Structure

```
NACC/
├── backend/                    # Express API server
│   └── src/
│       ├── config/env.ts       # Environment config
│       ├── middleware/auth.ts   # Authentication
│       ├── routes/             # API route handlers
│       ├── services/           # NetBox, SolarWinds, Ansible clients
│       └── types/              # TypeScript interfaces
├── frontend/                   # React application
│   └── src/
│       ├── api/client.ts       # API hooks (React Query)
│       ├── components/         # UI components
│       ├── hooks/useSocket.ts  # WebSocket connection
│       ├── store/              # Zustand state stores
│       └── types/              # TypeScript types
├── ansible/                    # Ansible playbooks and config
│   ├── playbooks/              # Read-only show commands
│   ├── inventory/              # NetBox dynamic inventory
│   └── group_vars/             # Connection variables
├── scripts/                    # Setup and dev scripts
│   ├── setup-linux.sh          # Linux environment setup
│   ├── start-dev.sh            # Start dev servers
│   └── mount-modules.sh        # VirtualBox mount helper
├── docker-compose.yml          # Docker Compose config
├── .env.example                # Environment template
└── ARCHITECTURE.md             # Detailed architecture docs
```

## Docker

```bash
docker-compose up               # Start frontend container
docker-compose down             # Stop services
```

Individual images:
```bash
docker build -f Dockerfile.backend -t nacc-backend .
docker build -f Dockerfile.frontend -t nacc-frontend .
```

## Development

```bash
npm run dev              # Start both backend and frontend
npm run backend:dev      # Backend only (port 3001)
npm run frontend:dev     # Frontend only (port 5173)
npm run build            # Production build
```

### Linux VM (VirtualBox Shared Folder)

If running on a VirtualBox VM with the project on a shared folder, the setup script handles vboxsf I/O limitations automatically by bind-mounting `node_modules` to the VM's local disk. After a VM reboot, run:

```bash
./scripts/mount-modules.sh
# Or just use start-dev.sh which handles this automatically
./scripts/start-dev.sh
```

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for detailed architecture documentation including data flow, service interactions, and design decisions.

## License

Private repository. All rights reserved.
