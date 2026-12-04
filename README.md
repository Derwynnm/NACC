# NACC 2.0

Network Automation Control Center brings Cisco Catalyst Center network health, device telemetry, Assurance issues, and a physical topology API into the existing NetBox inventory workspace. SolarWinds supplies optional monitoring and event history. Operators can run predefined read-only Netmiko commands. Administrators can save full running configurations to a private Gitea repository.

## Run with fixtures

Use Node.js 22.12 or newer, npm, and Python 3.10 or newer. The Node.js and Python test suites run against local fixtures and require no provider credentials.

```sh
npm ci
npm test
npm run build
npm run dev:mock
```

Open `http://localhost:5173` and select **Explore mock dashboard** to start a read-only session. Mock mode serves synthetic inventory, health, metrics, issues, topology, and IPAM data. It bypasses all upstream integrations and returns simulated job results. To exercise the admin workflow, supply your own local `ADMIN_PASSWORD` through the environment or a gitignored `.env` file, then sign in as `admin`.

## Connect a staging environment

1. Copy `.env.example` to `.env` and set only the services you intend to use. Keep service URLs and credentials on the server. Set downscoped Catalyst Center and read-only NetBox credentials first. Assign Gitea users to `NACC_VIEWERS`, `NACC_OPERATORS`, or `NACC_ADMINS`. The local admin account requires an explicit password of at least 12 characters.
2. If you intend to test troubleshooting or backups, install Python dependencies in a virtual environment. Set `PYTHON_EXECUTABLE` to its absolute Python path and `NETWORK_SSH_KNOWN_HOSTS` to a file containing verified staging device host keys. Use a device account with read-only command authorization.
3. Use `npm run dev` for local development. To serve the compiled frontend from Express on staging, run `npm run build`, set `NACC_SERVE_FRONTEND=true` and `NODE_ENV=production`, and run `npm run start --workspace=backend`. Configure an HTTPS reverse proxy for both `/api` and `/socket.io`, with a read timeout longer than 120 seconds for synchronous jobs. Add the exact frontend HTTPS origin to `CORS_ORIGINS`. Supply a trusted internal CA via `NODE_EXTRA_CA_CERTS` and `REQUESTS_CA_BUNDLE` if required.
4. Sign in and follow the staging checks in [ARCHITECTURE.md](ARCHITECTURE.md#staging-validation). Keep the backup repository private and scope its token to the repository.

```sh
python3 -m venv .venv
.venv/bin/pip install -r scripts/python/requirements.txt
```

NetBox defaults to the existing `access-switch` and `distribution-switch` roles. Set `NETBOX_DEVICE_ROLES` to the NetBox role slugs to include in inventory. Set `NETBOX_AUTH_SCHEME=Bearer` for a NetBox v2 token. Leave SolarWinds credentials unset to disable its panels and calls. Vite proxies the browser to the loopback Express server using the configured `API_PORT`.

See the [API contracts and integration architecture](ARCHITECTURE.md) and the [Netmiko script reference](scripts/python/README.md).
