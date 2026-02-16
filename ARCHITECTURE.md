# Network Automation Control Center

## Project Overview

A web application for managing network infrastructure across multiple sites with Cisco Catalyst 9300/9200 switches. Provides device visibility, SolarWinds monitoring, and Ansible-based automation from a single dashboard.

### Key Features
- **Device Visibility**: Two-panel layout with hierarchical site/device navigation
- **SolarWinds Monitoring**: Device health, events, alerts, and syslog from SolarWinds
- **Automation**: Trigger read-only network tasks via Ansible (show commands, config backup)

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    React Frontend (:5173)                    │
│  ┌──────────────┐  ┌─────────────────────────────────────┐  │
│  │  Left Panel  │  │          Right Panel                │  │
│  │  Site Tree   │  │  Device Info + SolarWinds Events +  │  │
│  │  - Sites     │  │  Syslog + Automation Buttons        │  │
│  │  - Devices   │  │                                     │  │
│  │  - Status    │  │                                     │  │
│  └──────────────┘  └─────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                 Express Backend (:3001)                      │
│  /api/netbox/*  /api/solarwinds/*  /api/automation/*         │
└─────────────────────────────────────────────────────────────┘
          │                │                │
          ▼                ▼                ▼
    ┌──────────┐    ┌────────────┐    ┌──────────┐
    │  NetBox  │    │ SolarWinds │    │ Ansible  │
    │ (NETBOX_ │    │ (SOLAR     │    │  (native)   │
    │  URL)    │    │  WINDS_URL)│    └────┬─────┘
    └──────────┘    └────────────┘         │
                                           ▼
                                    ┌────────────┐
                                    │  Switches  │
                                    │ (SSH)      │
                                    └────────────┘
```

---

## Technology Stack

| Component | Technology | Purpose |
|-----------|------------|---------|
| Frontend | React 18 + TypeScript | UI framework |
| Bundler | Vite | Fast development server |
| Styling | Tailwind CSS | Utility-first CSS |
| State | React Query + Zustand | Server/UI state |
| Backend | Express + TypeScript | API proxy server |
| Automation | Ansible (native) | Network automation |
| Version Control | Gitea | Config storage |

---

## Infrastructure Endpoints

All service URLs are configured via environment variables in `.env`. See `.env.example` for the full template.

| Service | Env Variable | Purpose |
|---------|-------------|---------|
| NetBox | `NETBOX_URL` | Network inventory (source of truth) |
| SolarWinds | `SOLARWINDS_URL` | SWIS REST API - device monitoring |
| Gitea | `GITEA_URL` | Configuration version control |
| Backend API | `API_PORT` (default 3001) | Application API server |
| Frontend | Vite dev server (default 5173) | Web application |

---

## Environment Variables

Copy `.env.example` to `.env` and fill in your values. Key sections:

- **Application branding**: `APP_NAME`, `APP_SHORT_NAME`, `APP_DESCRIPTION`
- **CORS**: `CORS_ORIGINS` (comma-separated allowed origins)
- **NetBox**: `NETBOX_URL`, `NETBOX_TOKEN`
- **SolarWinds**: `SOLARWINDS_URL`, `SOLARWINDS_USERNAME`, `SOLARWINDS_PASSWORD`
- **Gitea**: `GITEA_URL`, `GITEA_TOKEN`
- **Auth**: `ADMIN_PASSWORD`
- **Ansible**: `ANSIBLE_PLAYBOOK_PATH`, `ANSIBLE_INVENTORY_PATH`
- **Network devices**: `NETWORK_USERNAME`, `NETWORK_PASSWORD`

---

## Project Structure

```
project-root/
├── .env                          # Environment variables (not committed)
├── .env.example                  # Template for .env
├── CLAUDE.md                     # This file
├── package.json                  # Root workspace config
│
├── backend/                      # Express API Server
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts              # Server entry point
│       ├── config/
│       │   └── env.ts            # Environment config (centralized)
│       ├── middleware/
│       │   └── auth.ts           # Session-based authentication
│       ├── routes/
│       │   ├── index.ts          # Route aggregator + dashboard
│       │   ├── netbox.ts         # NetBox proxy routes
│       │   ├── solarwinds.ts     # SolarWinds proxy routes
│       │   └── automation.ts     # Ansible automation routes
│       ├── services/
│       │   ├── solarwinds.service.ts  # SWIS REST API client
│       │   ├── netbox.service.ts      # NetBox REST API client
│       │   ├── ansible.service.ts     # Ansible execution (native)
│       │   └── statusMonitor.service.ts # Real-time device polling
│       └── types/
│           └── index.ts          # TypeScript types
│
├── frontend/                     # React Application
│   ├── package.json
│   ├── vite.config.ts            # Vite config (injects APP_NAME from .env)
│   ├── tailwind.config.js
│   ├── index.html
│   └── src/
│       ├── main.tsx              # Entry point
│       ├── App.tsx               # Root component (auth check + layout)
│       ├── env.d.ts              # Type declarations for build-time globals
│       ├── api/
│       │   └── client.ts         # Axios client + React Query hooks
│       ├── components/
│       │   ├── auth/
│       │   │   └── LoginPage.tsx
│       │   ├── dashboard/
│       │   │   ├── DashboardOverview.tsx
│       │   │   └── JobHistory.tsx
│       │   ├── navigation/
│       │   │   ├── SiteTree.tsx
│       │   │   └── StatusIndicator.tsx
│       │   ├── device/
│       │   │   ├── DeviceDetails.tsx
│       │   │   ├── DeviceActions.tsx
│       │   │   └── CommandOutput.tsx
│       │   └── analytics/
│       │       ├── EventLogViewer.tsx
│       │       └── LogEntryRow.tsx
│       ├── hooks/
│       │   └── useSocket.ts
│       ├── store/
│       │   ├── authStore.ts
│       │   └── uiStore.ts
│       └── types/
│           └── index.ts
│
├── ansible/                      # Ansible playbooks
│   ├── ansible.cfg
│   ├── inventory/
│   │   └── netbox.yml
│   ├── group_vars/
│   │   └── all.yml
│   └── playbooks/
│       ├── show_running.yml
│       ├── show_version.yml
│       ├── show_interfaces.yml
│       ├── show_vlan.yml
│       ├── show_power_inline.yml
│       └── backup_config.yml
│
├── scripts/
│   └── setup-linux.sh            # Linux development environment setup
│
└── docker-compose.yml            # Docker setup for frontend
```

---

## API Routes

### Backend API Endpoints

#### NetBox Proxy
```
GET  /api/netbox/sites              # List all sites
GET  /api/netbox/sites/:facilityId  # Get site by facility ID
GET  /api/netbox/devices            # List all devices
GET  /api/netbox/devices/:id        # Get device details
```

#### SolarWinds Proxy
```
GET  /api/solarwinds/devices/:ip/health          # Device health by IP
GET  /api/solarwinds/devices/:ip/events           # Device events (time-filtered)
GET  /api/solarwinds/devices/:ip/alerts           # Active alerts
GET  /api/solarwinds/devices/:ip/alerts/history   # Alert history (time-filtered)
GET  /api/solarwinds/devices/:ip/logs             # Unified logs (events + alerts + syslog)
GET  /api/solarwinds/devices/:ip/syslogs          # Syslog messages (Warning+ severity)
GET  /api/solarwinds/health/bulk                  # All device health (cached 15s)
GET  /api/solarwinds/events/recent                # Recent events across inventory
GET  /api/solarwinds/syslogs/recent               # Recent syslog (Warning+) across inventory
```

#### Automation
```
POST /api/automation/run            # Trigger Ansible playbook
GET  /api/automation/jobs           # List all jobs
GET  /api/automation/jobs/:id       # Get job status
POST /api/automation/backup/:id     # Trigger config backup
GET  /api/automation/playbooks      # List available playbooks
```

---

## SolarWinds Monitoring

### SWIS REST API
- **Base URL**: Set via `SOLARWINDS_URL` in `.env`
- **Auth**: Basic Auth with domain credentials (set via `SOLARWINDS_USERNAME`)
- **Query Language**: SWQL (SolarWinds Query Language)
- **Query Endpoint**: `GET /SolarWinds/InformationService/v3/Json/Query?query=SWQL`

### Data Sources
| Entity | Purpose |
|--------|---------|
| `Orion.Nodes` | Device status, CPU, memory, response time, packet loss |
| `Orion.Events` | Device events (state changes, threshold violations) |
| `Orion.AlertActive` | Currently active alerts |
| `Orion.AlertHistory` | Historical alert records |
| `Orion.AlertObjects` | Alert-to-device mapping |
| `Orion.OLM.LogEntry` | Syslog messages (discovered automatically via metadata) |

### Key Implementation Notes
- NetBox devices are matched to SolarWinds nodes by **IP address**
- Syslog entity is auto-discovered (searches `Metadata.Entity` for syslog/OLM entities)
- Syslog columns are auto-discovered (queries `Metadata.Property` for the entity)
- The `Level` column in `Orion.OLM.LogEntry` stores **string** values ('Error', 'Warning', etc.)
- Severity filter uses `IN ('Emergency', 'Alert', 'Critical', 'Error', 'Warning')` for string-based levels

### SolarWinds Status Codes
| Code | Status | Color |
|------|--------|-------|
| 1 | Up | Green |
| 2 | Down | Red |
| 3 | Warning | Yellow |
| 9 | Unmanaged | Gray |

---

## Site Hierarchy

Sites are organized by **Facility ID** (3-letter codes from NetBox). Example:

```
Site Name (FACILITY_CODE)
├── FACILITY-9300-CORE
├── FACILITY-9200-SW1
└── FACILITY-9200-SW2
```

### Status Indicators
| Status | Icon | Condition |
|--------|------|-----------|
| Healthy | Green circle | Health >= 80, no issues |
| Warning | Yellow triangle | Health 50-79 or minor issues |
| Critical | Red circle | Health < 50 or critical issues |
| Unknown | Gray circle | No health data or offline |

---

## Automation Workflows

### Ansible Automation (Native Linux)

**Trigger**: POST request from web app to `/api/automation/run`
**Input**:
```json
{
  "deviceId": "123",
  "playbook": "show_version"
}
```

**Flow**:
1. Backend receives request
2. Executes Ansible playbook directly via `bash -c "ansible-playbook ..."`
3. Dynamic inventory: passes device IP directly (`-i '10.1.2.3,'`)
4. Returns output directly to web app

### Available Playbooks (Read-Only)

| Playbook | Command | Purpose |
|----------|---------|---------|
| `show_running.yml` | `show running-config` | View current config |
| `show_version.yml` | `show version` | Device info |
| `show_interfaces.yml` | `show ip interface brief` | Interface status |
| `show_vlan.yml` | `show vlan brief` | VLAN information |
| `show_power_inline.yml` | `show power inline` | PoE power status |
| `backup_config.yml` | Backup to Gitea | Save config to Git |

---

## UI Components

### Left Panel: Site Navigation
- Collapsible tree view
- Sites grouped by facility ID
- Device count per site
- Real-time status indicator (colored dot from SolarWinds health)
- Search/filter functionality

### Right Panel: Device Details
When a device is selected:

1. **Device Info Card**
   - Hostname, IP, Model
   - Serial number, Software version
   - Location (site/rack)

2. **SolarWinds Event Log Viewer**
   - Health summary bar (status, CPU%, memory%, response time, packet loss)
   - Time range selector (1h, 6h, 24h, 3d, 7d)
   - Two-column layout: Events & Alerts | Syslog Messages
   - "Not monitored" state for devices not in SolarWinds

3. **Automation Actions**
   - Show Version / Interfaces / VLANs / Running Config / PoE (buttons)
   - Backup to Gitea (button)
   - Job status indicator with expandable output

### Dashboard
- Network overview stats (total sites, devices, health breakdown)
- Recent events across all inventory devices
- Recent syslog messages (Warning+ severity)
- Job history with expandable output

---

## Development Commands

```bash
# Install dependencies
npm install

# Start backend (from root)
npm run backend:dev

# Start frontend (from root)
npm run frontend:dev

# Start both concurrently
npm run dev

# Build for production
npm run build
```

---

## Security Notes

### Read-Only Constraints
- All Ansible playbooks use `show` commands only
- No `cisco.ios.ios_config` module usage
- No configuration changes to network devices
- Backup to Gitea is safe (writes to Git, not devices)

### Credential Handling
- All credentials stored in `.env` (never in code)
- Backend proxies API calls (credentials never sent to browser)
- SolarWinds Basic Auth credentials stored server-side only
- `.env.example` provides a safe template with placeholder values

### Future Write Operations
When implementing write operations, add visual warnings:
```
[!] WARNING: This action will modify device configuration
```

---

## Testing

### API Connectivity Test
```bash
# Test NetBox
curl http://localhost:3001/api/netbox/sites

# Test SolarWinds
curl http://localhost:3001/api/solarwinds/devices/<device-ip>/health

# Test automation endpoint
curl -X POST http://localhost:3001/api/automation/run \
  -H "Content-Type: application/json" \
  -d '{"deviceId":"123","playbook":"show_version"}'
```

### End-to-End Test Flow
1. Load web app at http://localhost:5173
2. Verify site tree loads with site names
3. Click a device - verify details panel loads
4. Check SolarWinds monitoring section shows health/events/syslog
5. Click "Show Version" - verify output appears
6. Click "Backup Config" - verify file in Gitea

---

## Troubleshooting

### SolarWinds Connection Errors
- Check `SOLARWINDS_USERNAME` / `SOLARWINDS_PASSWORD` in `.env`
- Verify SolarWinds is reachable: `curl -k $SOLARWINDS_URL`
- Uses Basic Auth (no token refresh needed)
- Domain prefix may be required (e.g., `DOMAIN\username`)

### NetBox Connection Issues
- Verify `NETBOX_URL` and `NETBOX_TOKEN` in `.env`
- Test: `curl $NETBOX_URL/api/dcim/sites/ -H "Authorization: Token $NETBOX_TOKEN"`

### Automation Not Working
- Run the setup script: `./scripts/setup-linux.sh`
- Check Ansible is installed: `ansible --version`
- Verify `ANSIBLE_PLAYBOOK_PATH` in `.env` points to the correct directory
- Ensure network device credentials are correct in `.env`

### Syslog Not Showing
- The syslog entity is auto-discovered. Check backend logs for "Syslog entity found: ..."
- If no entity is found, your SolarWinds instance may not have the Orion Log Manager module
- The `Level` column uses string values — check logs for "Syslog severity type: string"

---

## References

- [SolarWinds SWIS REST API](https://github.com/solarwinds/OrionSDK/wiki/About-SWIS)
- [Ansible Network Modules](https://docs.ansible.com/ansible/latest/network/index.html)
