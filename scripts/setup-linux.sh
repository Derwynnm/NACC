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
# VirtualBox Shared Folders (vboxsf) can't handle the heavy I/O from npm install
# (thousands of small files). We install node_modules on the VM's LOCAL disk and
# bind-mount them over the shared folder locations. Source code stays on the SSD.
LOCAL_MODULES="$HOME/.nacc-node-modules"
echo "[4/5] Installing npm dependencies (on local disk to avoid vboxsf I/O issues)..."

# Create local directories for node_modules
mkdir -p "$LOCAL_MODULES/root"
mkdir -p "$LOCAL_MODULES/backend"
mkdir -p "$LOCAL_MODULES/frontend"

# Create node_modules dirs on the shared folder (mount targets)
mkdir -p "$PROJECT_DIR/node_modules"
mkdir -p "$PROJECT_DIR/backend/node_modules"
mkdir -p "$PROJECT_DIR/frontend/node_modules"

# Bind-mount local dirs over the shared folder node_modules
echo "  Mounting local node_modules over shared folder..."
sudo mount --bind "$LOCAL_MODULES/root" "$PROJECT_DIR/node_modules" 2>/dev/null || true
sudo mount --bind "$LOCAL_MODULES/backend" "$PROJECT_DIR/backend/node_modules" 2>/dev/null || true
sudo mount --bind "$LOCAL_MODULES/frontend" "$PROJECT_DIR/frontend/node_modules" 2>/dev/null || true

echo "  Installing root dependencies..."
cd "$PROJECT_DIR"
npm install --ignore-workspaces 2>/dev/null || npm install concurrently
echo "  Installing backend dependencies..."
cd "$PROJECT_DIR/backend"
npm install
echo "  Installing frontend dependencies..."
cd "$PROJECT_DIR/frontend"
npm install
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
echo "    2. Set ANSIBLE_PLAYBOOK_PATH to: $PROJECT_DIR/ansible/playbooks"
echo "    3. Set ANSIBLE_INVENTORY_PATH to: $PROJECT_DIR/ansible/inventory/netbox.yml"
echo "    4. Start the app (handles mounts + starts both servers):"
echo "         ./scripts/start-dev.sh"
echo ""
