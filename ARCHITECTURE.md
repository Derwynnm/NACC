# Network Automation Control Center

## Project Overview

A web application for managing network infrastructure across multiple sites with Cisco Catalyst 9300/9200 switches. Provides device visibility, SolarWinds monitoring, and automation from a single dashboard. Supports single-device and multi-device (site/category) configuration push, diff-based config restore, and structured show command output.

### Key Features
- **Device Visibility**: Two-panel layout with hierarchical site/device navigation; categories and sites are clickable for bulk operations
- **SolarWinds Monitoring**: Device health, events, alerts, and syslog from SolarWinds
- **Read-Only Automation**: Show commands and config backup via Python/Netmiko
- **Configuration Push**: Interface config (STP, port security, L2/L3, descriptions, negations) applied via Ansible `ios_config`; single-device or bulk (site/category)
- **Config Restore**: Diff last two Gitea backups → generate inverse IOS commands → apply via Ansible (password-gated)
- **Field Agent (Day 0)**: Serial console bridging — `nacc-agent.py` on a field tech's laptop relays console I/O over Socket.io; engineers interact via xterm.js terminal in the browser and push Day 0 config lines through the pipe; session logs committed to Gitea

---

## Architecture Rule: Python vs Ansible

> **Python scripts = read-only operations only.**
> All scripts in `scripts/python/` run `show` commands or backup operations via Netmiko.
> They never modify device configuration.
>
> **Ansible `ios_config` = all writes to devices.**
> `config_push.yml` is the only playbook that changes device state. It is used for
> both the Config Push form and the Restore from Backup feature. Using `ios_config`
> ensures idempotency and consistent error handling.

This separation is enforced in `backend/src/routes/automation.ts`:
- `PYTHON_COMMANDS` set → routes to `pythonService.runScript()`
- `config-push` and `restore` routes → routes to `ansibleService.runAnsiblePlaybook('config_push', ...)`

---

## Architecture

```
┌───────────────────────────────────────────────────────────────────┐
│                     React Frontend (:5173)                         │
│  ┌──────────────────┐  ┌───────────────────────────────────────┐  │
│  │   Left Panel     │  │           Right Panel                 │  │
│  │   SiteTree       │  │  selectedDevice → DeviceDetails       │  │
│  │   - Categories   │  │    Overview | Configuration | Restore │  │
│  │     (clickable)  │  │  selectedSite → GroupConfigView       │  │
│  │   - Sites        │  │  selectedCategory → GroupConfigView   │  │
│  │     (clickable)  │  │  showFieldAgent → FieldAgentPage      │  │
│  │   - Devices      │  │  none → DashboardOverview             │  │
│  │   - [FieldAgent] │  │                                       │  │
│  └──────────────────┘  └───────────────────────────────────────┘  │
└───────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌───────────────────────────────────────────────────────────────────┐
│                    Express Backend (:3001)                          │
│   /api/netbox/*   /api/solarwinds/*   /api/automation/*            │
└───────────────────────────────────────────────────────────────────┘
        │                │                   │
        ▼                ▼                   ├──────────────┐
  ┌──────────┐    ┌────────────┐             │              │
  │  NetBox  │    │ SolarWinds │      ┌──────────┐   ┌────────────┐
  │          │    │ (SWIS API) │      │ Python   │   │  Ansible   │
  └──────────┘    └────────────┘      │ (Netmiko)│   │ ios_config │
                                      │ read-only│   │  writes    │
                                      └─────┬────┘   └─────┬──────┘
                                            └──────┬────────┘
                                                   ▼
                                            ┌────────────┐
                                            │  Switches  │
                                            │   (SSH)    │
                                            └────────────┘
                                                   │
                                            ┌──────▼─────┐
                                            │   Gitea    │
                                            │  (backups) │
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
| Automation (reads) | Python 3 + Netmiko | Show commands, config backup |
| Automation (writes) | Ansible `ios_config` | Configuration push, restore |
| Version Control | Gitea | Config backup storage + restore source |

---

## Infrastructure Endpoints

All service URLs are configured via environment variables in `.env`. See `.env.example` for the full template.

| Service | Env Variable | Purpose |
|---------|-------------|---------|
| NetBox | `NETBOX_URL` | Network inventory (source of truth) |
| SolarWinds | `SOLARWINDS_URL` | SWIS REST API — device monitoring |
| Gitea | `GITEA_URL` | Configuration version control and restore source |
| Backend API | `API_PORT` (default 3001) | Application API server |
| Frontend | Vite dev server (default 5173) | Web application |

---

## Environment Variables

Copy `.env.example` to `.env` and fill in your values. Key sections:

- **Application**: `APP_NAME`, `APP_SHORT_NAME`, `APP_DESCRIPTION`
- **CORS**: `CORS_ORIGINS` (comma-separated allowed origins)
- **NetBox**: `NETBOX_URL`, `NETBOX_TOKEN`
- **SolarWinds**: `SOLARWINDS_URL`, `SOLARWINDS_USERNAME`, `SOLARWINDS_PASSWORD`, `SOLARWINDS_VERIFY_SSL`
- **Gitea**: `GITEA_URL`, `GITEA_TOKEN`, `GITEA_BACKUP_REPO` (format: `owner/repo`)
- **Auth**: `ADMIN_PASSWORD` — login password and restore operation authorization
- **Ansible**: `ANSIBLE_PLAYBOOK_PATH`, `ANSIBLE_INVENTORY_PATH`
- **Network devices**: `NETWORK_USERNAME`, `NETWORK_PASSWORD`, `NETWORK_SECRET` (enable secret)
- **Python**: `PYTHON_SCRIPTS_PATH`, `BACKUP_MAX_WORKERS`

---

## Project Structure

```
project-root/
├── .env                          # Environment variables (not committed)
├── .env.example                  # Template for .env
├── README.md                     # Project overview and quick start
├── ARCHITECTURE.md               # This file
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
│       │   ├── automation.ts     # Automation routes + in-memory job store
│       │   └── agent.ts          # Field Agent REST routes (session list, push, log)
│       ├── services/
│       │   ├── agent.service.ts        # Field Agent session store (in-memory)
│       │   ├── ansible.service.ts      # Ansible execution (config writes)
│       │   ├── gitea.service.ts        # Gitea REST client (commit history, diff, restore, log commit)
│       │   ├── netbox.service.ts       # NetBox REST API client
│       │   ├── python.service.ts       # Python script runner (read-only)
│       │   ├── solarwinds.service.ts   # SWIS REST API client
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
│       ├── App.tsx               # Root component (auth + layout + right panel routing)
│       ├── api/
│       │   └── client.ts         # Axios client + React Query hooks
│       ├── components/
│       │   ├── agent/
│       │   │   ├── ConsoleTerminal.tsx   # xterm.js terminal (serial output + keyboard relay)
│       │   │   ├── AgentSessionList.tsx  # Live session list with connect instructions
│       │   │   └── FieldAgentPage.tsx   # Day 0 provisioning page
│       │   ├── auth/
│       │   │   └── LoginPage.tsx
│       │   ├── dashboard/
│       │   │   ├── DashboardOverview.tsx
│       │   │   └── JobHistory.tsx
│       │   ├── navigation/
│       │   │   ├── SiteTree.tsx          # Clickable category/site/device tree + Field Agent link
│       │   │   └── StatusIndicator.tsx
│       │   ├── device/
│       │   │   ├── CommandTabs.tsx          # Tabbed structured show output
│       │   │   ├── configUtils.ts           # Shared ConfigForm + generateConfigLines()
│       │   │   ├── InterfaceConfigForm.tsx  # Shared form UI (all sections, collapsible)
│       │   │   ├── DeviceDetails.tsx        # Tab bar: Overview | Configuration | Restore
│       │   │   ├── DeviceActions.tsx        # Read-only show commands + backup buttons
│       │   │   ├── DeviceConfig.tsx         # Interface config wrapper (single device)
│       │   │   ├── InterfacePicker.tsx      # Two-step interface selection modal
│       │   │   └── RestoreBackup.tsx        # Restore-from-backup tab
│       │   ├── site/
│       │   │   └── GroupConfigView.tsx   # Site/category bulk config push view
│       │   └── analytics/
│       │       ├── EventLogViewer.tsx
│       │       └── LogEntryRow.tsx
│       ├── hooks/
│       │   └── useSocket.ts              # WebSocket: device status + agent session events
│       ├── store/
│       │   ├── authStore.ts
│       │   ├── commandStore.ts
│       │   └── uiStore.ts                # selectedDevice/Site/Category/FieldAgent + agentSessions
│       └── types/
│           └── index.ts
│
├── ansible/                      # Ansible playbooks (writes only)
│   ├── ansible.cfg
│   ├── inventory/
│   │   └── netbox.yml
│   ├── group_vars/
│   │   └── all.yml
│   └── playbooks/
│       ├── show_running.yml          # Read-only (via Python in practice)
│       ├── show_version.yml
│       ├── show_interfaces.yml
│       ├── show_vlan.yml
│       ├── show_power_inline.yml
│       ├── backup_config.yml
│       └── config_push.yml           # WRITE — ios_config push and restore
│
├── scripts/
│   ├── python/                   # Python scripts
│   │   ├── nacc-agent.py             # Field Agent — serial console bridge (standalone)
│   │   └── requirements-agent.txt    # Agent pip dependencies
│   ├── setup-linux.sh            # Linux development environment setup
│   ├── start-dev.sh              # Start dev servers
│   └── mount-modules.sh          # VirtualBox mount helper
│
└── docker-compose.yml            # Docker setup
```

---

## API Routes

### NetBox Proxy
```
GET  /api/netbox/sites              # List all sites
GET  /api/netbox/sites/:facilityId  # Get site by facility ID
GET  /api/netbox/devices            # List all devices (optional ?facility= filter)
GET  /api/netbox/devices/:id        # Get device details
```

### SolarWinds Proxy
```
GET  /api/solarwinds/devices/:ip/health          # Device health by IP
GET  /api/solarwinds/devices/:ip/events           # Device events (time-filtered)
GET  /api/solarwinds/devices/:ip/alerts           # Active alerts
GET  /api/solarwinds/devices/:ip/alerts/history   # Alert history (time-filtered)
GET  /api/solarwinds/devices/:ip/logs             # Unified logs (events + alerts + syslog)
GET  /api/solarwinds/devices/:ip/syslogs          # Syslog messages (Warning+ severity)
GET  /api/solarwinds/health/bulk                  # All device health (IP-keyed map, cached 15s)
GET  /api/solarwinds/events/recent                # Recent events across inventory
GET  /api/solarwinds/syslogs/recent               # Recent syslog (Warning+) across inventory
GET  /api/solarwinds/sites/:facilityId/syslogs    # Aggregated syslog for a facility
GET  /api/solarwinds/sites/:facilityId/events     # Aggregated events for a facility
```

### Automation
```
POST /api/automation/run                    # Trigger read-only Python script (show commands)
POST /api/automation/config-push            # Push interface config to one device (Ansible)
POST /api/automation/config-push-bulk       # Push config to multiple devices in parallel
GET  /api/automation/jobs                   # List all jobs (optional ?deviceId= filter)
GET  /api/automation/jobs/:id               # Get job status and output
POST /api/automation/backup/:id             # Trigger config backup (single device)
POST /api/automation/backup-all             # Backup all NACC inventory devices
GET  /api/automation/playbooks              # List available playbooks/scripts
GET  /api/automation/interfaces/:deviceId   # Live interface list from device (5-min cache)
GET  /api/automation/restore-preview/:id    # Diff between last two Gitea backups (read-only)
POST /api/automation/restore                # Apply inverse commands to restore previous config
```

### Field Agent
```
GET  /api/agent/sessions              # List active agent sessions
POST /api/agent/sessions/:id/push     # Push config lines through agent's serial port
GET  /api/agent/sessions/:id/log      # Replay buffered console output for a session
```

### Socket.io Events (real-time)

All events flow over the main `/` namespace unless noted. The `/agent` namespace is used exclusively for Python agent connections.

| Direction | Event | Payload | Description |
|---|---|---|---|
| Backend → Frontend | `device:status-change` | `{ deviceIp, deviceName, previousStatus, currentStatus }` | Device status changed |
| Backend → Frontend | `device:critical` | `{ deviceIp, deviceName, status }` | Device went down |
| Backend → Frontend | `agent:session-new` | `AgentSession` | New field agent connected |
| Backend → Frontend | `agent:session-end` | `{ agentId }` | Field agent disconnected |
| Backend → Frontend | `agent:output` | `{ agentId, data }` | Serial console chunk from agent |
| Frontend → Backend | `agent:keypress` | `{ agentId, data }` | Browser keystroke → relay to agent |
| Agent → Backend (`/agent`) | `agent:register` | `{ techName, serialPort, baudRate }` | Agent announces session |
| Agent → Backend (`/agent`) | `agent:data` | `{ data }` | Serial data from device |
| Backend → Agent (`/agent`) | `agent:push-line` | `{ line, delayMs }` | Send config line to serial |
| Backend → Agent (`/agent`) | `agent:push-done` | `{}` | All lines sent |
| Backend → Agent (`/agent`) | `agent:input` | `{ data }` | Browser keystroke forwarded to serial |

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

Sites are organized by **Facility ID** (3-letter codes from NetBox). Sites are categorized using the NetBox **tenant** field:

| Tenant value | Category |
|-------------|----------|
| `elementary` | Elementary Schools |
| `middle school` / `junior high` | Middle Schools |
| `high school` | High Schools |
| `administration` | Administration |

Name-based heuristics apply as fallback if tenant is not set.

```
Category: High Schools
  ├── Site: Lincoln HS (LHS)
  │     ├── LHS-9300-CORE
  │     └── LHS-9200-SW1
  └── Site: Washington HS (WHS)
        └── WHS-9300-CORE
```

### Status Indicators
| Status | Condition |
|--------|-----------|
| Healthy | Health ≥ 80, no issues |
| Warning | Health 50–79 or minor issues |
| Critical | Health < 50 or critical issues |
| Unknown | No health data or offline |

---

## Automation Workflows

### Available Playbooks

| Playbook | Runner | Writes? | Purpose |
|----------|--------|---------|---------|
| `show_running` | Python | No | View current config |
| `show_version` | Python | No | Device info, uptime, model |
| `show_interfaces` | Python | No | Interface status (also powers Interface Picker) |
| `show_vlan` | Python | No | VLAN configuration |
| `show_power_inline` | Python | No | PoE power status |
| `backup_config` | Python | Gitea only | Save running config to Gitea |
| `backup_all` | Python | Gitea only | Bulk backup all devices in parallel |
| `config_push` | **Ansible** | **Yes** | Push interface config via `ios_config` |

### Config Push Workflow

**Single device** — `POST /api/automation/config-push`
```json
{
  "deviceId": 123,
  "configLines": ["description Core Uplink", "no shutdown", "switchport mode access", "switchport access vlan 100"],
  "parentCmd": "interface GigabitEthernet1/0/1",
  "saveConfig": true
}
```

**Bulk push** — `POST /api/automation/config-push-bulk`
```json
{
  "deviceIds": [123, 124, 125],
  "configLines": ["switchport access vlan 20"],
  "parentCmd": "interface GigabitEthernet1/0/5",
  "saveConfig": false
}
```
Returns `{ jobs: Job[] }` immediately; each device runs Ansible in parallel.

**Config form sections** (all fields optional — only filled values generate IOS commands).
Common sections are always visible; less-used sections start collapsed (click heading to expand):

| Section | Fields | Always shown |
|---------|--------|-------------|
| Interface | name (required), description + `no`, admin state (no shut / shut) | ✓ |
| Layer 2/3 | mode (access/trunk/routed), access VLAN + `no`, trunk encapsulation, allowed/native VLANs + `no`, IP addr/mask + `no`, nonegotiate + `no` | ✓ |
| Spanning Tree | PortFast, BPDU Guard, Root Guard (unchanged/enabled/disabled) | ✓ |
| Port Security | enable, max MACs, violation mode, sticky MAC — with `no switchport port-security` | ✓ |
| Voice VLAN | voice VLAN ID + `no` (hidden when mode = trunk/routed) | collapsed |
| PoE | inline power (auto/never/static), consumption override mW + `no` | collapsed |
| Auto QoS | profile (voip cisco-phone / cisco-softphone / trust) + remove | collapsed |
| Storm Control | broadcast/multicast/unicast level % + `no`, violation action | collapsed |
| Speed & Duplex | speed (auto/10/100/1000/10000), duplex (auto/full/half) | collapsed |
| EtherChannel | channel-group ID + mode (active/passive/on/desirable/auto) + remove | collapsed |
| Security Hardening | DHCP snooping trust, ARP inspection trust, IP source guard, UDLD, CDP, LLDP TX/RX | collapsed |
| Advanced | MTU + `no`, IP helper + `no` (routed only), load-interval + `no` | collapsed |
| Save Config | checkbox — `save_when: always` in Ansible (`write memory`) | ✓ (footer) |

**Negation toggles**: Each negatable field has a `no` button. When active:
- Disables the value input (visually dimmed)
- Generates `no description`, `no switchport access vlan`, `no ip address`, etc. instead of the set command
- Negated lines appear red in the config preview

**Multi-interface**: InterfacePicker returns `string[]`. DeviceConfig loops `configPush.mutateAsync` for each interface, collecting separate job IDs.

---

## Field Agent Architecture

### Overview

```
[Cisco Catalyst] --RS232/USB--> [Field Tech Laptop]
                                        |
                                nacc-agent.py (Python)
                                   pyserial reads serial
                                   python-socketio client
                                        |
                                   /agent namespace
                                        |
                               [NACC Backend (:3001)]
                                  Socket.io /agent NS
                                  agentService session store
                                        |
                               [Browser UI / FieldAgentPage]
                               xterm.js terminal + push panel
```

### Session Lifecycle

1. **Tech runs agent**: `python nacc-agent.py --port /dev/ttyUSB0 --url https://nacc... --token <tok>`
2. **Agent connects** to `/agent` Socket.io namespace with Bearer token in `auth` field
3. **Auth middleware** validates token against the in-memory session store (same sessions as HTTP auth)
4. **Agent emits `agent:register`** — backend creates `AgentSession`, emits `agent:session-new` to all browser clients
5. **Serial data flows**: agent reads serial port → `agent:data` → backend appends to `outputLog` → `agent:output` → all browser xterm terminals
6. **Engineer types**: browser xterm `onData` → `agent:keypress` → backend → `/agent` namespace → `agent:input` to specific agent socket → serial port
7. **Day 0 push**: POST `/api/agent/sessions/:id/push` with `{ lines, delayMs }` → backend emits `agent:push-line` per line to agent → agent writes each line to serial with delay
8. **Disconnect**: agent socket disconnects → session removed → `agent:session-end` to browsers → full output log committed to Gitea

### Gitea Log Path

Session output is committed to: `field-agent-sessions/YYYY-MM-DD/{agentId}.log`
Uses `giteaService.commitLog()` — same PUT/POST pattern as config backups.

### Python Agent (`scripts/python/nacc-agent.py`)

| Flag | Default | Description |
|------|---------|-------------|
| `--port` | required | Serial port (`/dev/ttyUSB0`, `COM3`) |
| `--url` | required | NACC backend URL |
| `--token` | required | NACC auth token |
| `--baud` | 9600 | Serial baud rate |
| `--tech` | OS username | Tech name displayed in UI |

Dependencies: `pip install -r scripts/python/requirements-agent.txt`

---

## Gitea Restore Workflow

### `backend/src/services/gitea.service.ts`

The Gitea service provides diff-based restore by comparing the last two committed backups for a device.

**File path in Gitea**: `{facilityId}/{deviceName}.cfg`
**Gitea API calls used**:
```
GET /api/v1/repos/{GITEA_BACKUP_REPO}/commits?path={facility}/{device}.cfg&limit=2&token=...
GET /api/v1/repos/{GITEA_BACKUP_REPO}/raw/{sha}/{facility}/{device}.cfg?token=...
```

**`getRestoreDiff(facilityId, deviceName)` algorithm**:
1. Fetch last 2 commit metadata from Gitea
2. Fetch raw file content at each SHA
3. `parseInterfaceSections(config)` — splits running-config on `^interface ` lines → `Map<interfaceName, string[]>`
4. For each interface that differs between commits:
   - Lines in latest but not previous → `negateIosLine(line)` (e.g. `description x` → `no description`)
   - Lines in previous but not latest → restore as-is
5. Returns `RestoreDiff { latestCommit, previousCommit, changes: InterfaceChange[], hasChanges }`

**IOS negation rules** in `negateIosLine()`:
| Line | Negation |
|------|---------|
| `description <x>` | `no description` |
| `switchport mode <x>` | `no switchport mode` |
| `switchport access vlan <x>` | `no switchport access vlan` |
| `switchport trunk allowed vlan` | `no switchport trunk allowed vlan` |
| `switchport trunk native vlan` | `no switchport trunk native vlan` |
| `ip address <x> <x>` | `no ip address` |
| `no switchport` | `switchport` |
| `no shutdown` | `shutdown` |
| `shutdown` | `no shutdown` |
| `spanning-tree portfast` | `no spanning-tree portfast` |
| `spanning-tree bpduguard` | `no spanning-tree bpduguard` |
| `spanning-tree guard root` | `no spanning-tree guard root` |
| `switchport port-security` | `no switchport port-security` |
| *(anything else)* | `no <line>` (best-effort) |

**`POST /api/automation/restore`**:
1. Verify `password === config.adminPassword` → 401 if wrong
2. Call `getRestoreDiff()` again (fresh)
3. For each `InterfaceChange`, call `ansibleService.runAnsiblePlaybook('config_push', deviceIp, { configLines: change.restoreCommands, parentCmd: 'interface <name>' })`
4. Runs **sequentially** per interface (IOS config context order matters)
5. Returns `{ jobs: Job[] }`

---

## UI Components

### Left Panel: SiteTree

- Sites grouped by category (High Schools / Middle Schools / Elementary Schools / Administration)
- **Category rows**: chevron button toggles expand; name button navigates (`selectCategory`) AND expands. Selected category highlighted with blue left border.
- **Site rows**: chevron toggles expand; site name button navigates (`selectSite`) AND expands. Selected site highlighted with blue left border.
- **Device rows**: click navigates (`selectDevice`)
- Selecting any item clears the others (`selectedSiteId`, `selectedCategory`, `selectedDeviceId` are mutually exclusive in `uiStore.ts`)
- Search/filter by site name, facility ID, device hostname, IP
- Status filters (Healthy / Warning / Critical / Unknown)
- Real-time SolarWinds health status overlay on each device/site

### Right Panel Routing (App.tsx)

| Selected state | Right panel component |
|---------------|----------------------|
| `selectedDeviceId` | `DeviceDetails` |
| `selectedSiteId` | `GroupConfigView mode="site"` |
| `selectedCategory` | `GroupConfigView mode="category"` |
| none | `DashboardOverview` |

### GroupConfigView (`frontend/src/components/site/GroupConfigView.tsx`)

- **Header**: site/category name + icon, device count, healthy/critical breakdown
- **Device list**: checkbox per device (Select All / None), status dot, IP, device type; category mode shows site name column
- **Config form**: `<InterfaceConfigForm form={form} onChange={set} />` — identical rendering to DeviceConfig with all expanded sections
- **Interface picker**: device tab strip shows all checked devices; user can switch between them to browse port layouts from any device
- **Submit**: calls `useConfigPushBulk()` → `POST /api/automation/config-push-bulk` with all checked `deviceIds`
- **Job status table**: one row per device, real-time polling via `useJob(jobId)`

### DeviceDetails (`frontend/src/components/device/DeviceDetails.tsx`)

Three tabs: **Overview | Configuration | Restore**

**Overview tab**:
- `EventLogViewer` — SolarWinds health bar + events/alerts/syslog
- `CommandTabs` — tabbed structured show output (replaces `CommandOutput`)
- `DeviceActions` — read-only show command buttons + backup button

**Configuration tab**:
- `DeviceConfig` — full config form with negation toggles
- Interface field has a **Browse** button that opens `InterfacePicker`
- When multiple interfaces are selected: shown as deletable blue pills; Apply loops a job per interface
- Config preview renders all selected interfaces in sequence, negated lines in red

**Restore tab**:
- `RestoreBackup` — fetches diff via `useRestorePreview(deviceId)`
- Shows latest/previous commit metadata side by side
- Diff block per changed interface: removed lines (green, will be restored), added lines (red, will be negated), and the actual restore commands to be sent
- Password field + Save Config checkbox + Restore button (disabled until password entered)
- Job polling after submit; reset button to run again

### CommandTabs (`frontend/src/components/device/CommandTabs.tsx`)

Replaces the old `CommandOutput` collapsed list.

**Tab bar**: All | Show Version | Show Interfaces | Show VLANs | Running Config | PoE | Backup

**Structured parsers** (pure frontend functions, raw fallback if parsing fails):
- `parseShowVersion(raw)` → version card (hostname, model, IOS version, uptime, serial)
- `parseShowInterfaces(raw)` → sortable interface table
- `parseShowVlan(raw)` → VLAN table
- `parseShowPowerInline(raw)` → PoE table

**All tab**: chronological collapsed list — original CommandOutput behavior preserved.

### InterfacePicker (`frontend/src/components/device/InterfacePicker.tsx`)

Modal opened by the **Browse** button in DeviceConfig or GroupConfigView.
Fetches from `GET /api/automation/interfaces/:deviceId` (always fresh per open; `?refresh=true` bypasses both server and React Query caches). Refresh button inside the modal re-fetches live data.

**Props**:
- `deviceId` / `deviceName` — initial reference device
- `referenceDevices?: { id, name }[]` — when provided (bulk mode), shows a device tab strip so the user can browse any checked device's interface layout

**Step 1 — Switch selector**:
- Device tab strip at top (only in bulk mode with 2+ devices); switching device resets selection and forces a fresh fetch
- One card per stack member (Switch 1, 2, …) with port count, connected count, mini status dot grid
- Click to drill into that switch

**Step 2 — Port list**:
- Ports with checkboxes (click to toggle)
- Select All / Deselect All for this switch
- Range input pre-populated with switch prefix (e.g. `Gi1/0/1 – Gi1/0/24`)
- Back arrow returns to Step 1
- Checked ports accumulate across switches

**Footer**: "N ports selected" + "Use N ports" confirm button.
Calls `onSelect(string[])` with full interface names. In DeviceConfig, multiple ports create blue pill badges; Apply loops a separate job per interface.

### Dashboard (`DashboardOverview`)

- Network overview stats (total sites, devices, health breakdown)
- Recent events and syslog across all inventory devices
- Job history with expandable output

---

## Shared Config Form Architecture

The config form logic is split across two files to keep logic separate from UI:

### `configUtils.ts` — Data layer
`frontend/src/components/device/configUtils.ts` exports:
- `ConfigForm` interface — ~56 fields covering every configurable interface parameter + negation flags
- `DEFAULT_FORM` constant — all fields at their "do nothing" default
- `generateConfigLines(form: ConfigForm): string[]` — converts form state to ordered IOS config lines

### `InterfaceConfigForm.tsx` — UI layer
`frontend/src/components/device/InterfaceConfigForm.tsx` — the single source of truth for form UI.
Accepts `{ form: ConfigForm; onChange: (field, value) => void }`.
Renders all sections using a `CollapsibleSection` wrapper for less-common settings.
**Both `DeviceConfig` and `GroupConfigView` import this component** — no duplicated JSX.

### How they connect
```
configUtils.ts          InterfaceConfigForm.tsx
──────────────          ───────────────────────
ConfigForm              Props: { form, onChange }
DEFAULT_FORM            Renders all sections
generateConfigLines()   ← form state drives command preview

DeviceConfig.tsx                    GroupConfigView.tsx
────────────────                    ───────────────────
useState<ConfigForm>(DEFAULT_FORM)  useState<ConfigForm>(DEFAULT_FORM)
<InterfaceConfigForm ... />         <InterfaceConfigForm ... />
+ interface picker                  + device checklist
+ apply/job-status footer           + bulk apply/job-table footer
```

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

### Credential Handling
- All credentials stored in `.env` (never in code)
- Backend proxies API calls (credentials never sent to browser)
- SolarWinds Basic Auth credentials stored server-side only
- `.env.example` provides a safe template with placeholder values

### Config Push Safety
- Live config preview shows exact IOS commands before the user presses Apply
- Negated lines (`no description`, etc.) appear in **red** in the preview
- An explicit "Apply Config" button and device-name warning prevent accidental pushes
- The "Save configuration" checkbox must be explicitly checked for `write memory` to run
- Bulk push shows a per-device job table — operator sees each result independently

### Restore Safety
- `POST /api/automation/restore` verifies `password === config.adminPassword` server-side (returns 401 if wrong)
- The RestoreBackup component shows a full diff preview before any password is entered
- RestoreBackup calls `restore-preview` first (read-only) and only enables the Restore button once `hasChanges === true` and password is entered
- Restore commands run **sequentially** per interface (not fire-and-forget) so partial failures are visible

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

# Test interface picker endpoint
curl http://localhost:3001/api/automation/interfaces/123

# Test restore preview
curl http://localhost:3001/api/automation/restore-preview/123
```

### End-to-End Test Flow
1. Load app at `http://localhost:5173`
2. Verify site tree loads with categorized sites
3. Click a **category** (e.g. High Schools) — right panel shows GroupConfigView with device checklist
4. Check 2+ devices → fill form → click Browse → InterfacePicker opens → select Switch 1 → check ports → confirm → Apply
5. Click a **site name** — right panel shows GroupConfigView for that site
6. Click a **device** — Overview tab shows SolarWinds events + CommandTabs
7. Run "Show Interfaces" → Interfaces tab appears with formatted table
8. Go to Configuration tab → fill form → Browse interface → apply to single device
9. Go to Restore tab → verify diff loads; enter password → restore → verify on switch

---

## Troubleshooting

### SolarWinds Connection Errors
- Check `SOLARWINDS_USERNAME` / `SOLARWINDS_PASSWORD` in `.env`
- Verify SolarWinds is reachable: `curl -k $SOLARWINDS_URL`
- Uses Basic Auth (no token refresh needed)
- Domain prefix may be required (e.g. `DOMAIN\username`)

### NetBox Connection Issues
- Verify `NETBOX_URL` and `NETBOX_TOKEN` in `.env`
- Test: `curl $NETBOX_URL/api/dcim/sites/ -H "Authorization: Token $NETBOX_TOKEN"`

### Ansible Not Working
- Run the setup script: `./scripts/setup-linux.sh`
- Check Ansible is installed: `ansible --version`
- Verify `ANSIBLE_PLAYBOOK_PATH` and `ANSIBLE_INVENTORY_PATH` in `.env`
- Check `NETWORK_SECRET` is set if devices require an enable secret
- Review `ansible/ansible.cfg` — `[paramiko_connection]` section disables SSH key scanning

### Interface Picker Empty
- The picker calls `GET /api/automation/interfaces/:deviceId` which runs `show_interfaces.py`
- Ensure the device is reachable via SSH and credentials are correct
- Results are cached 5 minutes server-side; restart backend to clear cache

### Restore Preview Error
- Ensure the device has **at least two commits** in Gitea (`{facilityId}/{deviceName}.cfg`)
- Check `GITEA_URL`, `GITEA_TOKEN`, `GITEA_BACKUP_REPO` in `.env`
- The device's `facilityId` (from NetBox) must match the folder name in the Gitea repo

### Syslog Not Showing
- The syslog entity is auto-discovered. Check backend logs for "Syslog entity found: ..."
- If no entity is found, your SolarWinds instance may not have the Orion Log Manager module
- The `Level` column uses string values — check logs for "Syslog severity type: string"

---

## References

- [SolarWinds SWIS REST API](https://github.com/solarwinds/OrionSDK/wiki/About-SWIS)
- [Ansible cisco.ios.ios_config module](https://docs.ansible.com/ansible/latest/collections/cisco/ios/ios_config_module.html)
- [Gitea REST API](https://gitea.io/api/swagger)
- [Netmiko documentation](https://ktbyers.github.io/netmiko/)
