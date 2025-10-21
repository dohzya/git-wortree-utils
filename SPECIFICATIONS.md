# git-worktree-utils Specifications

## CLI Interface

### git-worktree-utils

Wrapper around `git worktree` commands with enhanced functionality and hooks
support.

```bash
# Add : add a worktree
git-worktree-utils add <branch> [<path>]           # Add worktree for branch
git-worktree-utils add <branch> --from=main       # Add worktree based on main branch
git-worktree-utils add <branch> --force           # Force creation even if dirty
git-worktree-utils add <branch> --open            # Open in Wezterm after creation

# List : list worktrees
git-worktree-utils list                           # List all worktrees (hides bare.git)

# Open : open a worktree
git-worktree-utils open <path>                    # Open worktree in new Wezterm tab

# Lock : lock a worktree
git-worktree-utils lock <path>                    # Lock worktree at path

# Move : move a worktree
git-worktree-utils move <path> <new-path>         # Move worktree to new location

# Remove : remove a worktree
git-worktree-utils remove <branch>                # Remove worktree + branch
git-worktree-utils remove <branch> --keep-branch  # Keep the branch
git-worktree-utils remove <branch> --force        # Force even with changes

# Prune : prune worktrees
git-worktree-utils prune                          # Prune worktree administrative files

# Unlock : unlock a worktree
git-worktree-utils unlock <path>                  # Unlock worktree at path

# Repair : repair a worktree
git-worktree-utils repair <path>                  # Repair worktree at path
```

### git-hooks

Generic hook management tool for Git repositories.

```bash
# List : list hooks
git-hooks list                                    # List all hooks
git-hooks list --enabled                          # List only enabled hooks
git-hooks list --disabled                         # List only disabled hooks
git-hooks list --sample                           # List only hooks with samples

# Enable : enable a hook
git-hooks enable <hook-name>                      # Enable hook from sample or disabled version
git-hooks enable <hook-name> --force             # Force enable even if conflicted

# Disable : disable a hook
git-hooks disable <hook-name>                     # Disable hook (rename to .disabled)

# Delete : delete a hook
git-hooks delete <hook-name>                      # Delete hook (if disabled)
git-hooks delete <hook-name> --force              # Force delete even if enabled

# Execute : execute a hook
git-hooks execute <hook-name>                     # Execute hook if enabled
git-hooks execute <hook-name> --force             # Execute even if disabled
```

### Options

#### Global options (both tools)

- `-h, --help` : Help
- `-v, --version` : Version
- `-V, --verbose` : Verbose mode
- `--debug` : Debug mode

## Native Hooks System

### Hook Locations

Hooks are stored in Git's standard hooks directory:

- Regular repos: `<repo-root>/.git/hooks/`
- Bare repos: `<repo-root>/bare.git/hooks/`

### Hook States

- **enabled**: Hook file exists and is executable
- **disabled**: Hook file exists but is not executable, OR
  `<hook-name>.disabled` exists
- **conflicted**: Both `<hook-name>` and `<hook-name>.disabled` exist
- **sample**: `<hook-name>.sample` file exists

### Worktree Hooks

Hooks triggered during worktree operations:

#### pre-add-worktree / post-add-worktree

- **Trigger**: Before/after creating a worktree
- **CWD**: Current worktree (pre) / New worktree (post)
- **Variables**: `GIT_WT_ROOT`, `GIT_WT_MAIN_PATH`, `GIT_WT_WORKTREE_PATH`

#### pre-remove-worktree / post-remove-worktree

- **Trigger**: Before/after removing a worktree
- **CWD**: Worktree being removed (pre) / Main worktree (post)
- **Variables**: `GIT_WT_ROOT`, `GIT_WT_MAIN_PATH`, `GIT_WT_WORKTREE_PATH`

#### pre-lock-worktree / post-lock-worktree

- **Trigger**: Before/after locking a worktree
- **CWD**: Worktree being locked
- **Variables**: `GIT_WT_ROOT`, `GIT_WT_MAIN_PATH`, `GIT_WT_WORKTREE_PATH`

#### pre-move-worktree / post-move-worktree

- **Trigger**: Before/after moving a worktree
- **CWD**: Original path (pre) / New path (post)
- **Variables**: `GIT_WT_ROOT`, `GIT_WT_MAIN_PATH`, `GIT_WT_WORKTREE_PATH`

#### pre-prune-worktree / post-prune-worktree

- **Trigger**: Before/after pruning worktrees
- **CWD**: Current worktree
- **Variables**: `GIT_WT_ROOT`, `GIT_WT_MAIN_PATH`, `GIT_WT_WORKTREE_PATH`

#### pre-unlock-worktree / post-unlock-worktree

- **Trigger**: Before/after unlocking a worktree
- **CWD**: Worktree being unlocked
- **Variables**: `GIT_WT_ROOT`, `GIT_WT_MAIN_PATH`, `GIT_WT_WORKTREE_PATH`

#### pre-repair-worktree / post-repair-worktree

- **Trigger**: Before/after repairing a worktree
- **CWD**: Worktree being repaired
- **Variables**: `GIT_WT_ROOT`, `GIT_WT_MAIN_PATH`, `GIT_WT_WORKTREE_PATH`

### Environment Variables

All hooks receive these environment variables:

```bash
GIT_WT_ROOT            # Path to the git repository root
GIT_WT_MAIN_PATH       # Path to the main worktree
GIT_WT_WORKTREE_PATH   # Path to the current worktree
```

### Hook Management Commands

#### Enable Hook

1. If hook is already enabled: no-op
2. If hook exists but not executable: make executable
3. If `<hook-name>.disabled` exists: copy to `<hook-name>` and make executable
4. If `<hook-name>.sample` exists: copy to `<hook-name>` and make executable
5. If conflicted and `--force`: make `<hook-name>` executable
6. Otherwise: error

#### Disable Hook

1. If hook is already disabled: no-op
2. If hook is enabled: rename `<hook-name>` to `<hook-name>.disabled` and remove
   execute permissions
3. If conflicted and `--force`: rename `<hook-name>` to `<hook-name>.disabled`
   and remove execute permissions
4. Otherwise: error

#### Delete Hook

1. If hook is enabled and no `--force`: error
2. If conflicted and no `--force`: error
3. Otherwise: delete both `<hook-name>` and `<hook-name>.disabled`

## Directory Structures

### Classic structure (default)

```
my-project/
└── main/              # Main worktree (main branch)
    ├── .git/          # Git repository
    │   └── hooks/     # Hooks directory
    ├── src/
    └── ...
```

### Bare structure (with --bare)

```
my-project/
├── bare.git/          # Bare git repository
│   └── hooks/         # Hooks directory
└── main/              # Main worktree (main branch)
    ├── src/
    └── ...
```

### After creating worktrees

```
my-project/
├── bare.git/          # (if --bare)
├── main/              # Main worktree
├── feature-login/     # Worktree for feature/login branch
└── fix-bug/           # Worktree for fix/bug branch
```

## Hook Examples

### post-add-worktree

```bash
#!/bin/bash
# .git/hooks/post-add-worktree

echo "New worktree created at: $GIT_WT_WORKTREE_PATH"

# Install dependencies if package.json exists
if [ -f "$GIT_WT_WORKTREE_PATH/package.json" ]; then
    cd "$GIT_WT_WORKTREE_PATH"
    npm install
fi

# Copy environment files
if [ -f "$GIT_WT_MAIN_PATH/.env.example" ]; then
    cp "$GIT_WT_MAIN_PATH/.env.example" "$GIT_WT_WORKTREE_PATH/.env"
fi
```

### pre-remove-worktree

```bash
#!/bin/bash
# .git/hooks/pre-remove-worktree

echo "Removing worktree at: $GIT_WT_WORKTREE_PATH"

# Backup any uncommitted changes
if [ -n "$(git status --porcelain)" ]; then
    echo "Warning: Uncommitted changes detected"
    git stash push -m "Auto-stash before worktree removal"
fi
```

## Specific behaviors

### Automatic detection of current worktree

```bash
# In my-project/main/
git-worktree-utils add feature/new
# → Creates branch based on current ref of main

# In my-project/feature-login/
git-worktree-utils add feature/sub-feature
# → Creates branch based on feature/login
```

### Creation with remote upstream

```bash
# If origin/feature/login exists but not locally
git-worktree-utils add feature/login
# → Creates worktree + local branch that tracks origin/feature/login

# Create based on another branch
git-worktree-utils add feature/new-feature --from=main
# → Creates worktree + branch based on main
```
