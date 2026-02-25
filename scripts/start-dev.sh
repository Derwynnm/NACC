#!/bin/bash
# =============================================================================
# NACC Linux Dev Server
# Mounts node_modules from local disk and starts both backend + frontend.
# Usage: ./scripts/start-dev.sh
# =============================================================================

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
LOCAL_MODULES="$HOME/.nacc-node-modules"

# --- Mount node_modules from local disk only if running on vboxsf ---
# On a native filesystem (ext4, xfs, etc.) node_modules lives in the project
# directory normally — no bind mounts needed.
FSTYPE=$(findmnt -n -o FSTYPE --target "$PROJECT_DIR" 2>/dev/null || echo "native")

if [ "$FSTYPE" = "vboxsf" ]; then
    echo "Checking node_modules mounts (vboxsf detected)..."
    for dir in root backend frontend; do
        if [ "$dir" = "root" ]; then
            TARGET="$PROJECT_DIR/node_modules"
        else
            TARGET="$PROJECT_DIR/$dir/node_modules"
        fi

        if mountpoint -q "$TARGET" 2>/dev/null; then
            echo "  $dir — already mounted"
        else
            mkdir -p "$LOCAL_MODULES/$dir" "$TARGET"
            sudo mount --bind "$LOCAL_MODULES/$dir" "$TARGET"
            echo "  $dir — mounted"
        fi
    done
fi

# --- Start both dev servers ---
echo ""
echo "Starting backend + frontend..."
echo ""
cd "$PROJECT_DIR"
npx concurrently \
    --names "backend,frontend" \
    --prefix-colors "blue,green" \
    "npm run dev --prefix backend" \
    "npm run dev --prefix frontend"
