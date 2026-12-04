# NACC 2.0 architecture

## Runtime and ownership

| Layer | Responsibility |
| --- | --- |
| React, TypeScript, Vite | Network overview, inventory tree, optional SolarWinds events, and authorized troubleshooting and backup workflows |
| Express and Socket.IO | Same-origin session handling, provider adapters, API projections, job tracking, and authenticated status events |
| Catalyst Center | Primary network health, Assurance device metrics and issues, and physical topology |
| NetBox | Read-only source for sites and device inventory, primary management addresses, and IPAM assignment metadata |
| SolarWinds | Optional SWIS health fallback for inventory devices without a Catalyst record or during a Catalyst device-telemetry outage, and optional event, alert, and syslog history |
| Python and Netmiko | Fixed read-only `show` commands against approved Cisco devices from NetBox |
| Gitea | Optional account authentication and administrator-triggered backup storage in a private repository |

Device health joins Catalyst and SolarWinds with NetBox on the server using management addresses. Active is a NetBox lifecycle state. Devices without telemetry remain unknown unless the inventory state is offline or failed. The existing dashboard keeps its NetBox site and switch counts even when a telemetry provider is unavailable. A failed inventory read sets `inventoryAvailable: false`. Provider cards distinguish disabled, unavailable, and valid empty results.

Full running configurations go only to Gitea on backup jobs. The browser-visible running configuration command returns a summary of recognized structural and interface lines. Job output and monitoring responses omit device address fields. Display text is scrubbed for IP literals, URLs, and configured secrets. The IPAM response presents assignment ID, family, prefix length, and status. It omits the address itself.

## Integration modules

- **Catalyst** uses `POST /dna/system/api/v1/auth/token` for the login exchange and keeps the token server-side. A single token acquisition serves concurrent readers, and hourly token deployments get a 45-minute reuse window with one refresh on a 401. It reads `/dna/intent/api/v1/network-health`, `/dna/data/api/v1/networkDevices`, `/dna/data/api/v1/assuranceIssues`, and `/dna/intent/api/v1/topology/physical-topology`. The implementation targets the Catalyst Center 2.3.7.9 API surface. Device scores use a 0–10 scale and overall network health uses 0–100. A 0 device score without an explicit unreachable state is treated as unknown. Issues cover the last 24 hours and are ordered by most recent occurrence. See [Cisco network health](https://developer.cisco.com/docs/catalyst-center/2-3-7-4/get-overall-network-health/), [Cisco Assurance device schema](https://github.com/cisco-en-programmability/catalyst-center-api-specs/blob/main/Assurance/CE_Cat_Center_Org-AssuranceNetworkDevices-2.0.1-resolved.yaml), and [Cisco Assurance issue schema](https://github.com/cisco-en-programmability/catalyst-center-api-specs/blob/main/Assurance/CE_Cat_Center_Org-IssuesList-1.0.0-resolved.yaml).
- **NetBox** reads sites and devices via the DCIM API and resolves a device’s IPAM record by its preferred primary assignment ID. It follows same-origin, same-collection `next` links, rejects loops, and distinguishes missing records from upstream errors. Device identity and address are re-read before automation.
- **SolarWinds** uses SWIS REST with bounded reads and TLS verification. Bulk health uses stable NodeID pagination. Recent events and syslog are scoped to NetBox management addresses. Syslog discovery caches the selected entity and handles common Orion and OLM column variants. Unified logs can include available streams when an optional stream fails. The service rejects a response when all primary streams fail.
- **Shared HTTP and cache** limits Axios response bodies to 8 MiB, sets a four-second request timeout, and disables redirects. Reads retry up to twice on transient connection errors and select HTTP failures, using jitter and a capped `Retry-After`. No Gitea backup write is automatically retried. Integration pagination has a 24-second budget and a 200-page cap. NetBox lists and Catalyst datasets cache for 30 seconds. SolarWinds queries cache for 15 seconds and discovery for five minutes. Cache entries are bounded, process-local, and shared across concurrent identical requests. A failed request does not populate the cache.
- **Python** uses a fixed script allowlist, `execFile` argv, an isolated Python interpreter, a limited environment, a 120-second timeout, and bounded output. It takes a validated IP resolved from active Cisco NetBox inventory. Host keys must match the configured known-hosts file. Four jobs may execute at once, with a single active job per device. The Gitea Contents API uses the current SHA on updates, so a concurrent change fails safely. Node records generic job failures without raw stderr.

## API contracts

Responses use `{ success: true, data }` unless noted. Error responses contain `success: false`, `error`, stable `code`, and `requestId`. Provider errors use 502, provider timeouts use 504, disabled integrations use 503, unknown inventory or job IDs use 404, and invalid filters use 400. The reverse proxy should forward the same-origin session cookie for REST and Socket.IO upgrades.

| Method and path under `/api` | Access and response |
| --- | --- |
| GET `/health` | Public liveness. Returns `success` and advertises the demo sign-in only when it is enabled |
| POST `/auth/login`, POST `/auth/logout`, GET `/auth/me` | Login accepts `username` and `password` and sets an HttpOnly cookie. Login and session introspection give `username`, `role`, and `expiresAt`. Logout revokes the session. No token appears in the JSON |
| POST `/auth/demo` | Optional mock-only viewer sign-in |
| GET `/status` | Authenticated readiness summary. Each service is `healthy`, `unhealthy`, or `disabled` |
| GET `/dashboard` | Inventory counts and status distribution, Catalyst `health`, `metrics`, and `issues`, and optional SolarWinds status. Unavailable Catalyst sections are null |
| GET `/catalyst/health` | `score`, `observedAt`, monitored/healthy/unhealthy counts and timestamped trend |
| GET `/catalyst/devices` | Catalyst device IDs, labels, health scores and states, CPU and memory percentages, and sample timestamps where available |
| GET `/catalyst/issues` | Issue ID, title, priority, severity, site, last occurrence time, and related device ID where available |
| GET `/catalyst/topology` | Normalized `nodes: {id,label,type}[]` and `links: {id,source,target}[]`. IDs refer to the graph response. Links with missing endpoints are omitted |
| GET `/netbox/sites`, `/netbox/sites/:facilityId`, `/netbox/sites/:facilityId/devices`, `/netbox/devices[?facility=…]`, `/netbox/devices/:id` | Site/device projections keyed by NetBox ID or facility code. Device rows include `healthSource` |
| GET `/netbox/devices/:id/ipam` | Primary IPAM assignment metadata or null for an unassigned device |
| GET `/solarwinds/health/bulk`, `/solarwinds/events/recent`, `/solarwinds/syslogs/recent`, `/solarwinds/sites/:facilityId/events` | Optional SWIS routes; bulk health is keyed by NetBox device ID |
| GET `/solarwinds/devices/:device/{health,events,alerts,alerts/history,syslogs,logs}` | Optional monitoring, accepting a NetBox ID or a legacy address present in managed inventory. Time filters accept UTC ISO timestamps. The limit is 1–200 |
| GET `/solarwinds/syslog/discover`, `/automation/ansible/test` | Administrator diagnostics. Ansible status only checks CLI availability |
| POST `/automation/run`, POST `/automation/backup/:deviceId`, POST `/automation/execute` | Operator role for `show` jobs and admin role for backups. Run and execute accept `deviceId` and `playbook`. Execute retains legacy address lookup through NetBox. Caller-supplied command arguments are ignored. Run and backup wait for completion and return a tracked job with an explicit status |
| GET `/automation/jobs`, `/automation/jobs/:id`, `/automation/playbooks` | Jobs visible to their owner and admins. The command list is filtered by role |
| Socket.IO `/socket.io` | Cookie and origin checked at connection. Sessions are rechecked before event delivery and revoked sockets are swept every five seconds. Events use NetBox IDs and status values |

## Upgrade notes

Browser users sign in again after upgrade. API clients use the cookie issued by `/auth/login` and send it with authenticated requests. Integration readiness moved to authenticated `/status`. Use NetBox IDs in client requests and read `healthSource` for provider attribution. The login allowlists and the known-hosts file are required when enabling Gitea users and live SSH respectively. The running configuration summary replaces the full configuration in browser output. The full file is available in the private Gitea backup repository.

## Security and extension points

Explicit allowlists assign Gitea users viewer, operator, or administrator access. Viewer permits monitoring, operator adds read-only device commands, and administrator adds Gitea backup and access to all jobs. Login attempts are bounded per account and source. The browser uses a fixed eight-hour HttpOnly, SameSite Strict cookie, with Secure on HTTPS and in production. Write requests and WebSocket connections enforce the origin allowlist. Route errors omit provider response bodies, request credentials, and infrastructure URLs.

Sessions, caches, and job history are process-local. Use a single instance for this build. Multiple replicas would need shared sessions and throttling, a durable job store, a per-device distributed lock, and a shared event transport. Design a future topology view against the graph contract and correlate site or device IDs when staging establishes their cross-provider mapping. Configuration writes would need a separately reviewed service with scoped permissions, diff and dry-run, change approval, audit retention, and rollback. The current web application has no configuration push endpoint. The existing local Ansible playbooks remain available through the CLI.

## Verification

`npm test` exercises local HTTP fixtures and mock application routes, including pagination, retries, cache behavior, auth, WebSocket revocation, job access, and Gitea create/update logic with mocked Netmiko. `npm run build` builds the frontend and backend. Mock mode uses no real provider connection, SSH session, or Gitea write.

## Staging validation

| Service | Check before rollout |
| --- | --- |
| Catalyst Center | Confirm API version and Assurance entitlements. Compare site coverage, score scale, CPU and memory fields, issue ordering, topology nodes and links, and token renewal against the staging appliance. Verify multi-page responses and certificate trust |
| NetBox | Use a read-only staging account to confirm inventory counts across role/site pages, facility code handling, primary address and IPAM reference, token scheme, and address consistency across providers |
| SolarWinds | Validate SWIS pagination, event and syslog column variants, time-zone behavior, inventory scoping, and fallback during Catalyst outage |
| Authentication and sockets | Verify Gitea login with nominated test accounts and each role, certificate trust, secure cookies and origin enforcement across the reverse proxy, and a status event followed by logout/disconnect |
| Netmiko and Gitea | Verify host keys and read-only AAA authorization against designated staging devices. Confirm each fixed command and summary output. Use a disposable private Gitea repository to test backup create, update, concurrent-write conflict, and permission failure |
| Capacity | Measure pagination and job duration with staging-sized datasets. Decide on shared session/job storage before running more than one API replica |
