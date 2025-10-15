# git-worktree-utils Specifications

## CLI Interface

### Main commands

```bash
# Clone : clone a repo
git-worktree-utils clone <url> [<path>]           # Clone in classic structure
git-worktree-utils clone --bare <url> [<path>]    # Clone in bare.git + main/ structure

# Init : initialize a new repo
git-worktree-utils init [<path>]                  # Init classic structure
git-worktree-utils init --bare [<path>]           # Init bare.git + main/ structure

# Convert : convert an existing repo
git-worktree-utils convert                        # Prepare worktree config
git-worktree-utils convert --bare                 # Migrate to bare.git + main/

# Create : create a worktree
git-worktree-utils create <branch>                # Create worktree + branch (based on current ref)
git-worktree-utils create <branch> <upstream>     # Create worktree based on upstream
git-worktree-utils create <branch> --from=main    # Alternative for upstream
git-worktree-utils create <branch> --path=../custom  # Custom path

# List : list worktrees
git-worktree-utils list                           # Table format
git-worktree-utils list --json                    # JSON format

# Open : open in Wezterm
git-worktree-utils open <branch>                  # Open the worktree for this branch
git-worktree-utils open -c <branch>               # Create if doesn't exist (like create + open)
git-worktree-utils open --create <branch>         # Long form
git-worktree-utils open                           # Open an interactive selector

# Remove : remove worktree
git-worktree-utils remove <branch>                # Remove worktree + branch
git-worktree-utils remove <branch> --keep-branch  # Keep the branch
git-worktree-utils remove <branch> --force        # Force even with changes

# Run : run a command with context
git-worktree-utils run <command>                  # In current worktree (auto-detected)
git-worktree-utils run --worktree=<branch> <command>  # In a specific worktree
```

### Options

#### Options with both short AND long versions

- `-b, --bare` : Bare mode
- `-c, --create` : Create if doesn't exist
- `-f, --force` : Force the operation
- `-k, --keep-branch` : Keep the branch
- `-w, --worktree` : Specify a worktree
- `-j, --json` : JSON format
- `-h, --help` : Help
- `-v, --verbose` : Verbose mode
- `-V, --version` : Version

#### Options ONLY in long version

- `--from` : Specify the upstream
- `--path` : Specify a path
- `--no-wezterm` : Disable Wezterm

## Git Configuration

Configuration is stored via `git config` in the `worktree-utils.*` section:

```bash
# Project name (default: folder name)
git config worktree-utils.project.name "my-project"

# Files/folders to copy (supported patterns)
git config worktree-utils.files-to-copy ".env.local,.vscode/**,*.local"

# Hooks (shell commands)
git config worktree-utils.hook.before-create "echo 'Before create...'"
git config worktree-utils.hook.after-create "echo 'After create...'"
git config worktree-utils.hook.before-open "echo 'Before open...'"
git config worktree-utils.hook.after-open "echo 'After open...'"
git config worktree-utils.hook.before-remove "echo 'Before remove...'"

# Wezterm integration
git config worktree-utils.wezterm.enabled "true"

# Base path for worktrees (default: ../)
git config worktree-utils.worktree.base-path "../worktrees"

# Bare mode (true/false)
git config worktree-utils.repo.bare "true"

# Note: for the main branch, we use native git config
git config init.defaultBranch "main"
```

## Environment Variables

Provided in the `run` command and all hooks:

```bash
GIT_WT_ROOT            # Path to the git repository (bare.git or my-project/main/.git)
GIT_WT_MAIN_PATH       # Path to the main worktree (my-project/main)
GIT_WT_WORKTREE_PATH   # Path to the current worktree
GIT_WT_BRANCH          # Name of the current worktree branch
GIT_WT_IS_MAIN         # "true" if main worktree, "false" otherwise
GIT_WT_IS_BARE         # "true" if bare structure, "false" otherwise
GIT_WT_PROJECT_NAME    # Project name (from config or folder name)
GIT_WT_MAIN_BRANCH     # Main branch name (from git config init.defaultBranch)
```

## Directory Structures

### Classic structure (default)

```
my-project/
└── main/              # Main worktree (main branch)
    ├── .git/          # Git repository
    ├── src/
    └── ...
```

### Bare structure (with --bare)

```
my-project/
├── bare.git/          # Bare git repository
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

## Hook System

Hooks are shell commands executed at specific moments:

### before-create

Executed before creating a worktree.

- Environment variables: `GIT_WT_ROOT`, `GIT_WT_MAIN_PATH`, `GIT_WT_BRANCH` (new
  branch)
- Can be used to prepare the environment

### after-create

Executed after creating a worktree.

- Environment variables: `GIT_WT_ROOT`, `GIT_WT_MAIN_PATH`,
  `GIT_WT_WORKTREE_PATH`, `GIT_WT_BRANCH`
- Can be used to install dependencies

### before-open

Executed before opening a worktree (in the current worktree).

- Environment variables: `GIT_WT_ROOT`, `GIT_WT_MAIN_PATH`,
  `GIT_WT_WORKTREE_PATH`, `GIT_WT_BRANCH`
- Can be used to save the current state

### after-open

Executed after opening a worktree (in the opened worktree).

- Environment variables: `GIT_WT_ROOT`, `GIT_WT_MAIN_PATH`,
  `GIT_WT_WORKTREE_PATH`, `GIT_WT_BRANCH`
- Can be used to restore state or run commands

### before-remove

Executed before removing a worktree.

- Environment variables: `GIT_WT_ROOT`, `GIT_WT_MAIN_PATH`,
  `GIT_WT_WORKTREE_PATH`, `GIT_WT_BRANCH`
- Can be used to clean up or backup

## Patterns for files to copy

Support for gitignore-style patterns:

```bash
# Examples of supported patterns
.env.local              # Exact file
.vscode/**              # Recursive folder
*.local                 # All .local files
node_modules            # Entire folder
!dist                   # Exclusion (gitignore syntax)
```

## Specific behaviors

### Automatic detection of current worktree

```bash
# In my-project/main/
git-worktree-utils create feature/new
# → Creates branch based on current ref of main

# In my-project/feature-login/
git-worktree-utils create feature/sub-feature
# → Creates branch based on feature/login
```

### Creation with remote upstream

```bash
# If origin/feature/login exists but not locally
git-worktree-utils create feature/login
# → Creates worktree + local branch that tracks origin/feature/login

# Create based on another branch
git-worktree-utils create feature/new-feature main
# → Creates worktree + branch based on main
```

### Wezterm integration

- Automatic detection via `TERM_PROGRAM=WezTerm`
- Tab creation via `wezterm cli spawn --cwd <path>`
- Can be disabled with `--no-wezterm` or
  `git config worktree-utils.wezterm.enabled false`
