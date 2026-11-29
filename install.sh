#!/bin/sh
# Copy the plugin into the iCloud Obsidian vault. Then in Obsidian: Settings → Community plugins → refresh → enable "Chalk".
set -e
cd "$(dirname "$0")"
node test.js
D="$HOME/Library/Mobile Documents/iCloud~md~obsidian/Documents/.obsidian/plugins/chalk"
mkdir -p "$D"
cp main.js manifest.json styles.css "$D/"
echo "installed to $D"
