# Netmiko troubleshooting

NACC invokes fixed scripts via Python with a NetBox-managed Cisco device, an argv array, verified SSH host keys, and a limited set of credentials. Install the dependencies using the [staging setup](../../README.md#connect-a-staging-environment).

| Script | Device action |
| --- | --- |
| `show_version.py` | Show version and hardware information |
| `show_interfaces.py` | Show interface status and statistics |
| `show_vlan.py` | Show VLAN configuration |
| `show_power_inline.py` | Show inline power status |
| `show_running.py` | Read the running configuration. Express returns a redacted structural summary |
| `backup_config.py` | Read the running configuration and create or update a file in the private Gitea backup repository |

For direct CLI execution, set device credentials and verified host keys. The backup script accepts a device address, facility, and device name as positional arguments. If facility and name are omitted, it performs a read-only NetBox IPAM lookup using `NETBOX_URL` and `NETBOX_TOKEN`. Supply a private Gitea repository in `GITEA_BACKUP_REPO` as `owner/repository`. The Gitea token must be scoped to that repository and able to create or update a file. Treat backup contents as sensitive.
