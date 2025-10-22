// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { parseArgs } from "@std/cli/parse-args";
import { printRaw } from "../common/core.ts";
import {
  addWorktree,
  listWorktrees,
  lockWorktree,
  moveWorktree,
  openWorktree,
  pruneWorktrees,
  removeWorktreeSafe,
  repairWorktree,
  unlockWorktree,
} from "./core.ts";
import type { Ctx } from "../common/ctx.ts";
import type { CliCommand, GlobalOptions } from "../common/cli.ts";

const addCommand: CliCommand = {
  usage: () => `
add <branch> [<path>] [OPTIONS]

Add a worktree for an existing branch or create a new branch.

OPTIONS:
    -b, --branch <branch>     Create a new branch
    -f, --force               Force creation even if working tree is dirty
    --from <branch>           Create branch from this branch
    --open                    Open the worktree in a new Wezterm tab after creation
    -h, --help                Show help

EXAMPLES:
    git-worktree-utils add feature/new-feature
    git-worktree-utils add feature/new-feature ../feature-work
    git-worktree-utils add -b feature/new-feature main
    git-worktree-utils add feature/new-feature --open
`,

  execute: async (ctx: Ctx, args: string[]) => {
    const parsed = parseArgs(args, {
      boolean: ["force", "open", "help"],
      string: ["branch", "from"],
      alias: { force: "f", help: "h" },
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for add: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(addCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error("add requires at least one argument (branch name)");
    }

    if (parsed._.length > 2) {
      throw new Error(
        "add accepts at most 2 positional arguments (branch name and path)",
      );
    }

    const branch = parsed.branch || parsed._[0] as string;
    const path = parsed._.length > 1 ? parsed._[1] as string : undefined;

    await addWorktree(ctx, branch, {
      from: parsed.from,
      path,
      force: parsed.force,
      open: parsed.open,
    });
  },
};

const listCommand: CliCommand = {
  usage: () => `
list [OPTIONS]

List all worktrees.

OPTIONS:
    -h, --help                Show help

EXAMPLES:
    git-worktree-utils list
`,

  execute: async (ctx: Ctx, args: string[]) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
      alias: { help: "h" },
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for list: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(listCommand.usage());
      return;
    }

    await listWorktrees(ctx);
  },
};

const openCommand: CliCommand = {
  usage: () => `
open <path> [OPTIONS]

Open a worktree in a new Wezterm tab.

OPTIONS:
  -h, --help      Show this help message
  --dry-run       Show what would be executed without actually doing it

EXAMPLES:
  git-worktree-utils open ../feature-work
  git-worktree-utils open /path/to/worktree
  git-worktree-utils open ../feature-work --dry-run
`,

  execute: async (ctx: Ctx, args: string[]) => {
    const parsed = parseArgs(args, {
      boolean: ["help", "dry-run"],
      alias: { help: "h" },
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          // Allow global options to pass through
          const globalOptions = [
            "--debug",
            "--verbose",
            "--help",
            "--version",
            "--no-wezterm",
          ];
          if (globalOptions.includes(arg)) {
            return true;
          }
          throw new Error(`Unknown option for open: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(openCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error("open requires exactly one argument (path)");
    }

    if (parsed._.length > 1) {
      throw new Error(
        "open accepts at most 1 positional argument (path)",
      );
    }

    const path = parsed._[0] as string;
    await openWorktree(ctx, path, { dryRun: parsed["dry-run"] });
  },
};

const lockCommand: CliCommand = {
  usage: () => `
lock <path> [OPTIONS]

Lock a worktree.

OPTIONS:
    -h, --help                Show help

EXAMPLES:
    git-worktree-utils lock ../feature-work
`,

  execute: async (ctx: Ctx, args: string[]) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
      alias: { help: "h" },
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for lock: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(lockCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error("lock requires exactly one argument (path)");
    }

    if (parsed._.length > 1) {
      throw new Error(
        "lock accepts at most 1 positional argument (path)",
      );
    }

    const path = parsed._[0] as string;
    await lockWorktree(ctx, path);
  },
};

const moveCommand: CliCommand = {
  usage: () => `
move <path> <new-path> [OPTIONS]

Move a worktree to a new location.

OPTIONS:
    -h, --help                Show help

EXAMPLES:
    git-worktree-utils move ../feature-work ../new-location
`,

  execute: async (ctx: Ctx, args: string[]) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
      alias: { help: "h" },
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for move: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(moveCommand.usage());
      return;
    }

    if (parsed._.length < 2) {
      throw new Error(
        "move requires exactly two arguments (path and new-path)",
      );
    }

    if (parsed._.length > 2) {
      throw new Error(
        "move accepts at most 2 positional arguments (path and new-path)",
      );
    }

    const path = parsed._[0] as string;
    const newPath = parsed._[1] as string;
    await moveWorktree(ctx, path, newPath);
  },
};

const removeCommand: CliCommand = {
  usage: () => `
remove <branch> [OPTIONS]

Remove a worktree.

OPTIONS:
    -f, --force               Force removal even if working tree is dirty
    -k, --keep-branch         Keep the branch after removal
    -h, --help                Show help

EXAMPLES:
    git-worktree-utils remove feature/new-feature
    git-worktree-utils remove feature/new-feature --keep-branch
`,

  execute: async (ctx: Ctx, args: string[]) => {
    const parsed = parseArgs(args, {
      boolean: ["force", "keepBranch", "help"],
      alias: { force: "f", keepBranch: "k", help: "h" },
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for remove: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(removeCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error(
        "remove requires exactly one argument (branch name)",
      );
    }

    if (parsed._.length > 1) {
      throw new Error(
        "remove accepts at most 1 positional argument (branch name)",
      );
    }

    const branch = parsed._[0] as string;
    await removeWorktreeSafe(ctx, branch, {
      force: parsed.force,
      keepBranch: parsed.keepBranch,
    });
  },
};

const pruneCommand: CliCommand = {
  usage: () => `
prune [OPTIONS]

Prune worktree administrative files.

OPTIONS:
    -h, --help                Show help

EXAMPLES:
    git-worktree-utils prune
`,

  execute: async (ctx: Ctx, args: string[]) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
      alias: { help: "h" },
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for prune: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(pruneCommand.usage());
      return;
    }

    await pruneWorktrees(ctx);
  },
};

const unlockCommand: CliCommand = {
  usage: () => `
unlock <path> [OPTIONS]

Unlock a worktree.

OPTIONS:
    -h, --help                Show help

EXAMPLES:
    git-worktree-utils unlock ../feature-work
`,

  execute: async (ctx: Ctx, args: string[]) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
      alias: { help: "h" },
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for unlock: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(unlockCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error("unlock requires exactly one argument (path)");
    }

    if (parsed._.length > 1) {
      throw new Error(
        "unlock accepts at most 1 positional argument (path)",
      );
    }

    const path = parsed._[0] as string;
    await unlockWorktree(ctx, path);
  },
};

const repairCommand: CliCommand = {
  usage: () => `
repair <path> [OPTIONS]

Repair a worktree.

OPTIONS:
    -h, --help                Show help

EXAMPLES:
    git-worktree-utils repair ../feature-work
`,

  execute: async (ctx: Ctx, args: string[]) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
      alias: { help: "h" },
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for repair: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(repairCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error("repair requires exactly one argument (path)");
    }

    if (parsed._.length > 1) {
      throw new Error(
        "repair accepts at most 1 positional argument (path)",
      );
    }

    const path = parsed._[0] as string;
    await repairWorktree(ctx, path);
  },
};

const worktreesCommand: CliCommand = {
  usage: () => `
git-worktree-utils <subcommand>

Manage git worktrees with enhanced functionality.

SUBCOMMANDS:
    add <branch> [<path>]     Add a worktree
    list                      List all worktrees
    open <path>               Open a worktree in a new Wezterm tab
    lock <path>               Lock a worktree
    move <path> <new-path>    Move a worktree
    remove <branch>           Remove a worktree
    prune                     Prune worktree administrative files
    unlock <path>             Unlock a worktree
    repair <path>             Repair a worktree
    help                      Show help

OPTIONS:
    -h, --help                Show help
    -v, --version             Show version
    -V, --verbose             Verbose output
    --debug                   Debug output

EXAMPLES:
    git-worktree-utils add feature/new-feature
    git-worktree-utils list
    git-worktree-utils remove feature/new-feature
`,

  execute: async (ctx: Ctx, args: string[], globalOptions: GlobalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
      stopEarly: true,
      unknown: (_arg) => {
        return true;
      },
    });

    if (globalOptions.help || parsed.help) {
      printRaw(worktreesCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error(
        "git-worktree-utils requires a subcommand (add, list, open, lock, move, remove, prune, unlock, repair)",
      );
    }

    const subcommand = parsed._[0] as string;
    const subcommandArgs = parsed._.slice(1).map(String);

    switch (subcommand) {
      case "add":
        await addCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "list":
        await listCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "open":
        await openCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "lock":
        await lockCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "move":
        await moveCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "remove":
        await removeCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "prune":
        await pruneCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "unlock":
        await unlockCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "repair":
        await repairCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "help":
        if (subcommandArgs.length === 0) {
          printRaw(worktreesCommand.usage());
        } else {
          const helpSubcommand = subcommandArgs[0];
          const worktreesSubcommands: Record<string, CliCommand> = {
            add: addCommand,
            list: listCommand,
            open: openCommand,
            lock: lockCommand,
            move: moveCommand,
            remove: removeCommand,
            prune: pruneCommand,
            unlock: unlockCommand,
            repair: repairCommand,
          };

          const subcommand = worktreesSubcommands[helpSubcommand];
          if (!subcommand) {
            throw new Error(
              `Unknown worktrees subcommand: ${helpSubcommand}. Valid subcommands are: add, list, lock, move, remove, prune, unlock, repair`,
            );
          }

          printRaw(subcommand.usage());
        }
        break;
      default:
        throw new Error(
          `Unknown worktrees subcommand: ${subcommand}. Valid subcommands are: add, list, open, lock, move, remove, prune, unlock, repair, help`,
        );
    }
  },
};

export { worktreesCommand };
