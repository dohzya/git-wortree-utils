# git-worktree-utils

A CLI tool for managing Git worktrees with Wezterm integration, hook system, and
flexible configuration.

## Installation

```bash
# Compile from sources
deno task compile

# The binary will be created: ./git-worktree-utils
```

## Quick Usage

### Initialize a project

```bash
# Clone an existing repo
git-worktree-utils clone https://github.com/user/repo.git

# Or initialize a new repo
git-worktree-utils init my-project
```

### Manage worktrees

```bash
# Create a new worktree
git-worktree-utils create feature/new-feature

# List worktrees
git-worktree-utils list

# Open a worktree in Wezterm
git-worktree-utils open feature/new-feature

# Remove a worktree
git-worktree-utils remove feature/new-feature
```

### Execute commands with context

```bash
# Run a command in the current worktree
git-worktree-utils run "npm install"

# Run a command in a specific worktree
git-worktree-utils run -w feature/new-feature "npm test"
```

## Configuration

Configuration is done via `git config`:

```bash
# Files to copy during creation
git config worktree-utils.files-to-copy ".env.local,.vscode/**,*.local"

# Hooks
git config worktree-utils.hook.after-create "npm install"
git config worktree-utils.hook.after-open "npm run dev"

# Wezterm integration
git config worktree-utils.wezterm.enabled "true"
```

## Environment Variables

The `run` commands and hooks have access to:

- `GIT_WT_ROOT` : Path to the git repository
- `GIT_WT_WORKTREE_PATH` : Path to the current worktree
- `GIT_WT_BRANCH` : Name of the current branch
- `GIT_WT_PROJECT_NAME` : Project name
- And more...

## Complete Documentation

See [SPECIFICATIONS.md](./SPECIFICATIONS.md) for complete documentation.
