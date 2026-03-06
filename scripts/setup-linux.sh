#!/bin/bash
# =============================================================================
# NACC Linux Setup Script
# Run on Ubuntu/Debian to set up the development environment
# Usage: chmod +x scripts/setup-linux.sh && ./scripts/setup-linux.sh
# =============================================================================
set -e

echo ""
echo "============================================================"
echo "  NACC — Linux Development Environment Setup"
echo "============================================================"
echo ""

# Resolve project root (one level up from scripts/)
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

# 1. Install Node.js 20 LTS
echo "[1/5] Checking Node.js..."
if command -v node &>/dev/null; then
    echo "  Already installed: $(node --version)"
else
    echo "  Installing Node.js 20 LTS..."
    curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
    sudo apt-get install -y nodejs
    echo "  Installed: $(node --version)"
fi

# 2. Install Ansible
ANSIBLE_VENV="$HOME/.nacc-venv"
echo "[2/5] Checking Ansible..."
if command -v ansible &>/dev/null; then
    echo "  Already installed: $(ansible --version | head -1)"
else
    echo "  Installing Ansible via Python virtual environment..."
    sudo apt-get update
    sudo apt-get install -y python3-pip python3-venv
    python3 -m venv "$ANSIBLE_VENV"
    "$ANSIBLE_VENV/bin/pip" install ansible paramiko
    # Symlink ansible binaries into ~/.local/bin so they're on PATH
    mkdir -p "$HOME/.local/bin"
    for bin in ansible ansible-playbook ansible-galaxy ansible-vault ansible-config; do
        ln -sf "$ANSIBLE_VENV/bin/$bin" "$HOME/.local/bin/$bin"
    done
    export PATH="$HOME/.local/bin:$PATH"
    # Persist PATH addition
    if ! grep -q '.local/bin' ~/.bashrc 2>/dev/null; then
        echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
    fi
    echo "  Installed: $(ansible --version | head -1)"
fi

# 3. Install Ansible Cisco IOS collection
echo "[3/5] Installing Ansible collections..."
ansible-galaxy collection install cisco.ios ansible.netcommon 2>/dev/null || true
echo "  Done"

# 4. Install npm dependencies
# Detect filesystem type. VirtualBox shared folders (vboxsf) can't handle the
# heavy I/O from npm install (thousands of small files), so we install
# node_modules on the VM's local disk and bind-mount them over the project dirs.
# On a native filesystem (ext4, xfs, etc.) we just install directly.
echo "[4/5] Installing npm dependencies..."
FSTYPE=$(findmnt -n -o FSTYPE --target "$PROJECT_DIR" 2>/dev/null || echo "native")

if [ "$FSTYPE" = "vboxsf" ]; then
    echo "  Detected vboxsf — installing to local disk with bind mounts..."
    LOCAL_MODULES="$HOME/.nacc-node-modules"
    mkdir -p "$LOCAL_MODULES/root" "$LOCAL_MODULES/backend" "$LOCAL_MODULES/frontend"
    mkdir -p "$PROJECT_DIR/node_modules" "$PROJECT_DIR/backend/node_modules" "$PROJECT_DIR/frontend/node_modules"
    sudo mount --bind "$LOCAL_MODULES/root"     "$PROJECT_DIR/node_modules"          2>/dev/null || true
    sudo mount --bind "$LOCAL_MODULES/backend"  "$PROJECT_DIR/backend/node_modules"  2>/dev/null || true
    sudo mount --bind "$LOCAL_MODULES/frontend" "$PROJECT_DIR/frontend/node_modules" 2>/dev/null || true
else
    echo "  Native filesystem ($FSTYPE) — installing directly..."
fi

cd "$PROJECT_DIR"
npm install --ignore-workspaces 2>/dev/null || npm install concurrently
cd "$PROJECT_DIR/backend"  && npm install
cd "$PROJECT_DIR/frontend" && npm install
cd "$PROJECT_DIR"
echo "  Done"

# 5. Create .env if it doesn't exist
echo "[5/5] Checking .env..."
if [ ! -f "$PROJECT_DIR/.env" ]; then
    cp "$PROJECT_DIR/.env.example" "$PROJECT_DIR/.env"
    echo "  Created .env from .env.example"
    echo "  IMPORTANT: Edit .env with your actual credentials and paths"
else
    echo "  .env already exists"
fi

echo ""
echo "============================================================"
echo "  Setup Complete!"
echo "============================================================"
echo ""
echo "  Next steps:"
echo "    1. Edit .env with your credentials"
echo "    2. Set PYTHON_SCRIPTS_PATH to: $PROJECT_DIR/scripts/python"
echo "    3. Set ANSIBLE_PLAYBOOK_PATH to: $PROJECT_DIR/ansible/playbooks"
echo "    4. Set ANSIBLE_INVENTORY_PATH to: $PROJECT_DIR/ansible/inventory/netbox.yml"
echo "    5. Add your Python show scripts to: $PROJECT_DIR/scripts/python/"
echo "       (see scripts/python/README.md for the script interface contract)"
echo "    6. Start the app:"
echo "         ./scripts/start-dev.sh"
echo ""
