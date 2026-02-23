#!/bin/bash

# Deploy script for VaultSuggest plugin
# Usage: ./deploy.sh <vault-path>

if [ -z "$1" ]; then
  echo "Error: Vault path not provided"
  echo "Usage: ./deploy.sh <vault-path>"
  echo "Example: ./deploy.sh ~/Documents/MyVault"
  exit 1
fi

VAULT_PATH="$1"
PLUGIN_ID="vaultsuggest"
PLUGIN_DIR="$VAULT_PATH/.obsidian/plugins/$PLUGIN_ID"
DIST_DIR="./dist"

# Check if vault path exists
if [ ! -d "$VAULT_PATH" ]; then
  echo "Error: Vault path '$VAULT_PATH' does not exist"
  exit 1
fi

# Check if dist directory exists
if [ ! -d "$DIST_DIR" ]; then
  echo "Error: dist directory not found. Please build the plugin first."
  exit 1
fi

# Create plugin directory if it doesn't exist
echo "Creating plugin directory: $PLUGIN_DIR"
mkdir -p "$PLUGIN_DIR"

# Copy dist files
echo "Copying plugin files..."
cp "$DIST_DIR/main.js" "$PLUGIN_DIR/"
cp "$DIST_DIR/manifest.json" "$PLUGIN_DIR/"
cp "$DIST_DIR/styles.css" "$PLUGIN_DIR/"
cp "$DIST_DIR/sql-wasm.wasm" "$PLUGIN_DIR/"

echo "✓ Plugin deployed successfully to $PLUGIN_DIR"
echo ""
echo "Next steps:"
echo "1. Open Obsidian"
echo "2. Go to Settings → Community plugins"
echo "3. Reload plugins or restart Obsidian"
echo "4. Enable 'VaultSuggest'"

