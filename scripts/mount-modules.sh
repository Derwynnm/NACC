#!/bin/bash
# =============================================================================
# Re-mount node_modules from local disk over the shared folder.
# Run this after a VM reboot before starting the app.
# Usage: ./scripts/mount-modules.sh
# =============================================================================

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
LOCAL_MODULES="$HOME/.nacc-node-modules"

echo "Mounting local node_modules over shared folder..."

for dir in root backend frontend; do
    if [ "$dir" = "root" ]; then
        TARGET="$PROJECT_DIR/node_modules"
    else
        TARGET="$PROJECT_DIR/$dir/node_modules"
    fi

    # Skip if already mounted
    if mountpoint -q "$TARGET" 2>/dev/null; then
        echo "  $TARGET — already mounted"
        continue
    fi

    mkdir -p "$LOCAL_MODULES/$dir" "$TARGET"
    sudo mount --bind "$LOCAL_MODULES/$dir" "$TARGET"
    echo "  $TARGET — mounted"
done

echo "Done. You can now run the app."
