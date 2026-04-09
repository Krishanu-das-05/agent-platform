#!/bin/bash

# Worktree bootstrap script
# Runs automatically after Windsurf creates a new worktree.
# Executed inside the worktree directory; $ROOT_WORKSPACE_PATH points to the original workspace.

# Copy environment files
if [ -f "$ROOT_WORKSPACE_PATH/.env" ]; then
    cp "$ROOT_WORKSPACE_PATH/.env" .env
    echo "Copied .env file"
fi

if [ -f "$ROOT_WORKSPACE_PATH/.env.local" ]; then
    cp "$ROOT_WORKSPACE_PATH/.env.local" .env.local
    echo "Copied .env.local file"
fi

# Install dependencies
if [ -f "package.json" ]; then
    npm install
    echo "Installed npm dependencies"
fi

exit 0
