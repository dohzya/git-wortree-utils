// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { parseArgs } from "@std/cli/parse-args";
import { red } from "@std/fmt/colors";
import { setup } from "@std/log";
import { ConsoleHandler } from "@std/log/console-handler";
import { printRaw } from "./system.ts";
import {
  appendHook,
  clone,
  convert,
  type ConvertOptions as _ConvertOptions,
  create,
  createHook,
  type CreateOptions as _CreateOptions,
  deleteHook,
  env,
  executeHookCommand,
  init,
  list,
  listHooks,
  open,
  remove,
  type RemoveOptions as _RemoveOptions,
  run,
} from "./core.ts";
import type { Ctx } from "./ctx.ts";
import { createContext, withConfig, withRepoInfo } from "./ctx.ts";
import { loadConfig } from "./core.ts";
import { detectRepo } from "./git.ts";
import { hooksCommand as gitHooksCommand } from "./hooks/cli.ts";

interface GlobalOptions {
  readonly help?: boolean;
  readonly version?: boolean;
  readonly verbose?: boolean;
  readonly debug?: boolean;
  readonly noWezterm?: boolean;
}

interface CliCommand {
  readonly usage: () => string;
  readonly execute: (
    ctx: Ctx,
    args: string[],
    globalOptions: GlobalOptions,
  ) => Promise<void>;
}

const VERSION = "0.1.0";

const cloneCommand: CliCommand = {
  usage: () => `
clone <url> [path]

Clone a repository.

OPTIONS:
    -b, --bare               Clone as bare repository
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils clone https://github.com/user/repo.git
    git-worktree-utils clone --bare https://github.com/user/repo.git my-project
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["bare", "help"],
      string: ["path"],
      alias: { bare: "b" },
      "--": true,
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for clone: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(cloneCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error("clone requires a URL");
    }

    if (parsed._.length > 2) {
      throw new Error(
        `clone accepts at most 2 positional arguments (url and optional path)`,
      );
    }

    await clone(ctx, parsed._[0] as string, {
      bare: parsed.bare,
      path: parsed.path || parsed._[1] as string,
    });
  },
};

const initCommand: CliCommand = {
  usage: () => `
init [path]

Initialize a new repository.

OPTIONS:
    -b, --bare               Initialize as bare repository
    --project <name>         Project name (default: current directory name)
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils init
    git-worktree-utils init --bare my-project
    git-worktree-utils init --project foo
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["bare", "help"],
      string: ["path", "project"],
      alias: { b: "bare" },
      "--": true,
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for init: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(initCommand.usage());
      return;
    }

    if (parsed._.length > 1) {
      throw new Error(`init accepts at most 1 positional argument (path)`);
    }

    await init(ctx, {
      bare: parsed.bare,
      path: parsed._[0] as string || parsed.path,
      project: parsed.project,
    });
  },
};

const convertCommand: CliCommand = {
  usage: () => `
convert

Convert existing repository.

OPTIONS:
    -b, --bare               Convert to bare repository
    --config-only            Only add git-worktree-utils configuration
    --name <name>            Set project name
    --dry-run                Show what would be done without doing it
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils convert
    git-worktree-utils convert --bare
    git-worktree-utils convert --config-only
    git-worktree-utils convert --name "my-awesome-project"
    git-worktree-utils convert --dry-run
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["bare", "help", "configOnly", "dryRun"],
      string: ["name"],
      alias: { bare: "b", configOnly: "config-only", dryRun: "dry-run" },
      "--": true,
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for convert: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(convertCommand.usage());
      return;
    }

    if (parsed._.length > 0) {
      throw new Error(`convert does not accept positional arguments`);
    }

    const repoInfo = await detectRepo(ctx, Deno.cwd());
    const enrichedCtx = withRepoInfo(ctx, repoInfo);
    await convert(enrichedCtx, {
      bare: parsed.bare,
      configOnly: parsed.configOnly,
      project: parsed.name,
      dryRun: parsed.dryRun,
    });
  },
};

const createCommand: CliCommand = {
  usage: () => `
create <branch>

Create a new worktree.

OPTIONS:
    --from <branch>          Base branch to create from
    --path <path>            Custom path for worktree
    -f, --force              Force creation
    --no-wezterm            Disable Wezterm integration
    --dry-run                Show what would be done without doing it
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils create feature/new-feature
    git-worktree-utils create feature/new-feature --from main
    git-worktree-utils create feature/new-feature --path ../custom-path
    git-worktree-utils create feature/new-feature --dry-run
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["force", "help", "no-wezterm", "dryRun"],
      string: ["from", "path"],
      alias: { force: "f", dryRun: "dry-run" },
      "--": true,
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for create: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(createCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error("create requires a branch name");
    }

    if (parsed._.length > 1) {
      throw new Error(`create accepts at most 1 positional argument (branch)`);
    }

    const repoInfo = await detectRepo(ctx, Deno.cwd());
    const config = await loadConfig(repoInfo);
    const enrichedCtx = withConfig(withRepoInfo(ctx, repoInfo), config);
    await create(enrichedCtx, parsed._[0] as string, {
      from: parsed.from,
      path: parsed.path,
      force: parsed.force,
      noWezterm: parsed["no-wezterm"],
      dryRun: parsed.dryRun,
    });
  },
};

const openCommand: CliCommand = {
  usage: () => `
open [branch]

Open worktree in Wezterm.

OPTIONS:
    -c, --create             Create worktree if it doesn't exist
    --no-wezterm            Disable Wezterm integration
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils open feature/new-feature
    git-worktree-utils open -c feature/new-feature
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["create", "help", "no-wezterm"],
      string: ["branch"],
      alias: { create: "c" },
      "--": true,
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

    if (parsed._.length > 1) {
      throw new Error(`open accepts at most 1 positional argument (branch)`);
    }

    const branch = parsed._[0] as string;
    if (branch) {
      const repoInfo = await detectRepo(ctx, Deno.cwd());
      const config = await loadConfig(repoInfo);
      const enrichedCtx = withConfig(withRepoInfo(ctx, repoInfo), config);
      await open(enrichedCtx, branch, {
        create: parsed.create,
        noWezterm: parsed["no-wezterm"],
      });
    } else {
      throw new Error("Interactive selector not yet implemented");
    }
  },
};

const removeCommand: CliCommand = {
  usage: () => `
remove [branch]

Remove a worktree. If no branch is specified, removes the current worktree.

OPTIONS:
    -f, --force              Force removal
    -k, --keep-branch        Keep the branch
    --dry-run                Show what would be done without doing it
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils remove                    # Remove current worktree
    git-worktree-utils remove feature/new-feature
    git-worktree-utils remove feature/new-feature --force
    git-worktree-utils remove feature/new-feature --dry-run
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["force", "keep-branch", "help", "dryRun"],
      alias: { force: "f", "keep-branch": "k", dryRun: "dry-run" },
      "--": true,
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

    if (parsed._.length > 1) {
      throw new Error(`remove accepts at most 1 positional argument (branch)`);
    }

    const repoInfo = await detectRepo(ctx, Deno.cwd());
    const config = await loadConfig(repoInfo);
    const enrichedCtx = withConfig(withRepoInfo(ctx, repoInfo), config);
    await remove(enrichedCtx, parsed._[0] as string | undefined, {
      force: parsed.force,
      keepBranch: parsed["keep-branch"],
      dryRun: parsed.dryRun,
    });
  },
};

const runCommand: CliCommand = {
  usage: () => `
run <command>

Run command with worktree context.

OPTIONS:
    -w, --worktree <branch>  Specify worktree
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils run "npm install"
    git-worktree-utils run -w feature/new-feature "npm test"
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
      string: ["worktree"],
      alias: { worktree: "w" },
      "--": true,
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for run: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(runCommand.usage());
      return;
    }

    let commandArgs = parsed._;
    if (parsed["--"] && parsed["--"].length > 0) {
      commandArgs = parsed["--"];
    }

    if (commandArgs.length === 0) {
      throw new Error("run requires a command");
    }

    let commandString: string;
    if (commandArgs.length >= 2 && commandArgs[1] === "-c") {
      const [shell, flag, ...cmdParts] = commandArgs;
      commandString = `${shell} ${flag} "${cmdParts.join(" ")}"`;
    } else {
      commandString = commandArgs.join(" ");
    }

    const repoInfo = await detectRepo(ctx, Deno.cwd());
    const config = await loadConfig(repoInfo);
    const enrichedCtx = withConfig(withRepoInfo(ctx, repoInfo), config);
    await run(enrichedCtx, commandString, {
      worktree: parsed.worktree,
    });
  },
};

const listCommand: CliCommand = {
  usage: () => `
list

List all worktrees.

OPTIONS:
    -j, --json               Output as JSON
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils list
    git-worktree-utils list --json
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["json", "help"],
      alias: { json: "j" },
      "--": true,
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

    if (parsed._.length > 0) {
      throw new Error(`list does not accept positional arguments`);
    }

    await list(ctx, { json: parsed.json });
  },
};

const hooksListCommand: CliCommand = {
  usage: () => `
hooks list

List all hooks.

OPTIONS:
    --configured             Show only configured hooks
    -j, --json               Output as JSON
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils hooks list
    git-worktree-utils hooks list --configured
    git-worktree-utils hooks list --json
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["configured", "json", "help"],
      alias: { json: "j" },
      "--": true,
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for hooks list: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(hooksListCommand.usage());
      return;
    }

    if (parsed._.length > 0) {
      throw new Error(`hooks list does not accept positional arguments`);
    }

    await listHooks(ctx, {
      configured: parsed.configured,
      json: parsed.json,
    });
  },
};

const hooksCreateCommand: CliCommand = {
  usage: () => `
hooks create <hook-name> <command>

Create a new hook.

OPTIONS:
    -f, --force              Force overwrite if hook already exists
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils hooks create after-open "echo 'Yo'"
    git-worktree-utils hooks create before-create "npm install"
    git-worktree-utils hooks create after-create "cp GIT_WT_ROOT/tpl/Taskfile.yml ." --force
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["help", "force"],
      alias: { force: "f" },
      "--": true,
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for hooks create: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(hooksCreateCommand.usage());
      return;
    }

    if (parsed._.length < 2) {
      throw new Error("hooks create requires hook name and command");
    }

    const hookName = parsed._[0] as string;
    const command = parsed._.slice(1).join(" ");

    await createHook(ctx, hookName, command, { force: parsed.force });
  },
};

const hooksAppendCommand: CliCommand = {
  usage: () => `
hooks append <hook-name> <command>

Append a command to an existing hook.

OPTIONS:
    --allow-empty            Allow appending even if hook doesn't exist
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils hooks append after-create "task setup"
    git-worktree-utils hooks append after-create "npm install" --allow-empty
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["help", "allowEmpty"],
      alias: { "allow-empty": "allowEmpty" },
      "--": true,
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for hooks append: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(hooksAppendCommand.usage());
      return;
    }

    if (parsed._.length < 2) {
      throw new Error("hooks append requires hook name and command");
    }

    const hookName = parsed._[0] as string;
    const command = parsed._.slice(1).join(" ");

    await appendHook(ctx, hookName, command, { allowEmpty: parsed.allowEmpty });
  },
};

const hooksDeleteCommand: CliCommand = {
  usage: () => `
hooks delete <hook-name>

Delete a hook.

OPTIONS:
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils hooks delete after-open
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
      "--": true,
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for hooks delete: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(hooksDeleteCommand.usage());
      return;
    }

    if (parsed._.length !== 1) {
      throw new Error("hooks delete requires exactly one hook name");
    }

    const hookName = parsed._[0] as string;

    await deleteHook(ctx, hookName);
  },
};

const hooksExecuteCommand: CliCommand = {
  usage: () => `
hooks execute <hook-name>

Execute a specific hook.

OPTIONS:
    -w, --worktree <branch>  Specify worktree (default: current worktree)
    --dry-run                Show what would be executed without doing it
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils hooks execute after-open
    git-worktree-utils hooks execute before-create --worktree feature/new-feature
    git-worktree-utils hooks execute after-open --dry-run
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["help", "dryRun"],
      string: ["worktree"],
      alias: { worktree: "w", dryRun: "dry-run" },
      "--": true,
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for hooks execute: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(hooksExecuteCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error("hooks execute requires exactly one hook name");
    }

    if (parsed._.length > 1) {
      throw new Error(
        "hooks execute accepts at most 1 positional argument (hook name)",
      );
    }

    const hookName = parsed._[0] as string;

    const repoInfo = await detectRepo(ctx, Deno.cwd());
    const config = await loadConfig(repoInfo);
    const enrichedCtx = withConfig(withRepoInfo(ctx, repoInfo), config);
    await executeHookCommand(enrichedCtx, hookName, {
      worktree: parsed.worktree,
      dryRun: parsed.dryRun,
    });
  },
};

const hooksCommand: CliCommand = {
  usage: () => `
hooks <subcommand>

Manage git-worktree-utils hooks.

SUBCOMMANDS:
    list                      List all hooks
    create <hook-name> <cmd>  Create a new hook
    append <hook-name> <cmd>  Append a command to an existing hook
    delete <hook-name>        Delete a hook
    execute <hook-name>       Execute a specific hook
    help                      Show help

OPTIONS:
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils hooks list
    git-worktree-utils hooks create after-create "cp GIT_WT_ROOT/tpl/Taskfile.yml ."
    git-worktree-utils hooks append after-create "task setup"
    git-worktree-utils hooks delete after-open
    git-worktree-utils hooks execute after-open
`,

  execute: async (ctx, args, globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
      stopEarly: true,
      unknown: (_arg) => {
        return true;
      },
    });

    if (globalOptions.help) {
      printRaw(hooksCommand.usage());
      return;
    }

    if (parsed.help) {
      printRaw(hooksCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error(
        "hooks requires a subcommand (list, create, append, delete, execute)",
      );
    }

    const subcommand = parsed._[0] as string;
    const subcommandArgs = parsed._.slice(1).map(String);

    switch (subcommand) {
      case "list":
        await hooksListCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "create":
        await hooksCreateCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "append":
        await hooksAppendCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "delete":
        await hooksDeleteCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "execute":
        await hooksExecuteCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "help":
        if (subcommandArgs.length === 0) {
          // No subcommand specified, show general hooks help
          printRaw(hooksCommand.usage());
        } else {
          // Show help for specific hooks subcommand
          const helpSubcommand = subcommandArgs[0];
          const hooksSubcommands: Record<string, CliCommand> = {
            list: hooksListCommand,
            create: hooksCreateCommand,
            append: hooksAppendCommand,
            delete: hooksDeleteCommand,
            execute: hooksExecuteCommand,
          };

          const subcommand = hooksSubcommands[helpSubcommand];
          if (!subcommand) {
            throw new Error(
              `Unknown hooks subcommand: ${helpSubcommand}. Valid subcommands are: list, create, append, delete, execute`,
            );
          }

          printRaw(subcommand.usage());
        }
        break;
      default:
        throw new Error(
          `Unknown hooks subcommand: ${subcommand}. Valid subcommands are: list, create, append, delete, execute, help`,
        );
    }
  },
};

const envCommand: CliCommand = {
  usage: () => `
env [variable-name]

Display environment variables available in worktree contexts.

OPTIONS:
    --shell <shell>              Output in shell format (sh, fish)
    --json                       Output in JSON format
    -w, --worktree <branch>      Specify worktree (default: current worktree)
    -h, --help                   Show help

EXAMPLES:
    git-worktree-utils env                    # Show all variables
    git-worktree-utils env GIT_WT_ROOT       # Show specific variable
    git-worktree-utils env --shell sh        # Output for shell sourcing
    git-worktree-utils env --shell fish      # Output for fish shell
    git-worktree-utils env --json            # Output in JSON format
    git-worktree-utils env --worktree main   # Show variables for specific worktree

USAGE IN SCRIPTS:
    # In bash/sh:
    export GIT_WT_ROOT=$(git-worktree-utils env GIT_WT_ROOT)

    # In fish:
    set -gx GIT_WT_ROOT (git-worktree-utils env GIT_WT_ROOT)

    # Source all variables in bash/sh:
    eval $(git-worktree-utils env --shell sh)

    # Source all variables in fish:
    git-worktree-utils env --shell fish | source
`,
  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["help", "json"],
      string: ["shell", "worktree"],
      alias: { worktree: "w" },
      "--": true,
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for env: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(envCommand.usage());
      return;
    }

    if (parsed._.length > 1) {
      throw new Error(
        "env accepts at most 1 positional argument (variable name)",
      );
    }

    const variableName = parsed._[0] as string | undefined;

    const repoInfo = await detectRepo(ctx, Deno.cwd());
    const config = await loadConfig(repoInfo);
    const enrichedCtx = withConfig(withRepoInfo(ctx, repoInfo), config);

    await env(enrichedCtx, variableName, {
      shell: parsed.shell,
      json: parsed.json,
      worktree: parsed.worktree,
    });
  },
};

const helpCommand: CliCommand = {
  usage: () => `
help [command]

Show help for a specific command or general help.

OPTIONS:
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils help
    git-worktree-utils help clone
    git-worktree-utils help create
`,
  execute: (_ctx, args, globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
      stopEarly: true,
      unknown: (_arg) => {
        return true;
      },
    });

    if (globalOptions.help || parsed.help) {
      printRaw(helpCommand.usage());
      return Promise.resolve();
    }

    if (parsed._.length === 0) {
      // No command specified, show general help
      showHelp();
      return Promise.resolve();
    }

    const commandName = parsed._[0] as string;
    const command = commands[commandName];

    if (!command) {
      throw new Error(`Unknown command: ${commandName}`);
    }

    // Show help for the specific command
    printRaw(command.usage());
    return Promise.resolve();
  },
};

const commands: Record<string, CliCommand> = {
  clone: cloneCommand,
  init: initCommand,
  convert: convertCommand,
  create: createCommand,
  delete: removeCommand,
  env: envCommand,
  "git-hooks": gitHooksCommand,
  help: helpCommand,
  hooks: hooksCommand,
  list: listCommand,
  open: openCommand,
  remove: removeCommand,
  run: runCommand,
};

function showHelp(): void {
  const commandEntries = Object.entries(commands);

  // Generate commands section dynamically
  const commandsSection = commandEntries
    .map(([name, command]) => {
      const usage = command.usage();
      // Extract the first line (command signature) from usage
      const firstLine = usage.trim().split("\n")[0];

      // Handle different cases for command signatures
      let signature: string;
      if (firstLine.startsWith(name)) {
        // Command name matches usage (e.g., "clone <url> [path]")
        signature = firstLine.substring(name.length).trim();
      } else {
        // Command name differs from usage (e.g., delete -> remove)
        // Extract just the parameters part
        const parts = firstLine.split(" ");
        if (parts.length > 1) {
          signature = parts.slice(1).join(" ");
        } else {
          signature = firstLine;
        }
      }

      return `    ${name} ${signature}`;
    })
    .join("\n");

  printRaw(`
git-worktree-utils v${VERSION}

A CLI tool to manage Git worktrees with Wezterm integration.

USAGE:
    git-worktree-utils <COMMAND> [OPTIONS]

COMMANDS:
${commandsSection}

GLOBAL OPTIONS:
    -h, --help                   Show help
    -v, --verbose                Verbose output
    -V, --version                Show version
    --debug                      Debug mode with detailed logs
    --no-wezterm                Disable Wezterm integration

EXAMPLES:
    git-worktree-utils clone https://github.com/user/repo.git
    git-worktree-utils create feature/new-feature
    git-worktree-utils open feature/new-feature
    git-worktree-utils run "npm install"
`);
}

function showVersion(): void {
  printRaw(`git-worktree-utils v${VERSION}`);
}

export async function main(): Promise<void> {
  try {
    const args = Deno.args;

    if (args.length === 0) {
      showHelp();
      return;
    }

    const commandNames = Object.keys(commands);

    let commandIndex = -1;
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (commandNames.includes(arg)) {
        commandIndex = i;
        break;
      }
    }

    if (commandIndex === -1) {
      showHelp();
      return;
    }

    const globalArgs = args.slice(0, commandIndex);
    const commandName = args[commandIndex];
    const commandArgs = args.slice(commandIndex + 1);

    const globalParsedBefore = parseArgs(globalArgs, {
      boolean: ["help", "version", "verbose", "debug", "no-wezterm"],
      alias: { help: "h", version: "V", verbose: "v" },
      stopEarly: true,
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown global option: ${arg}`);
        }
        return true;
      },
    });

    const globalParsedAfter = parseArgs(commandArgs, {
      boolean: ["help", "version", "verbose", "debug", "no-wezterm"],
      alias: { help: "h", version: "V", verbose: "v" },
      stopEarly: false,
      unknown: (_arg) => {
        return true;
      },
    });

    const globalOptions: GlobalOptions = {
      help: globalParsedBefore.help,
      version: globalParsedBefore.version,
      verbose: globalParsedBefore.verbose || globalParsedAfter.verbose,
      debug: globalParsedBefore.debug || globalParsedAfter.debug,
      noWezterm: globalParsedBefore["no-wezterm"] ||
        globalParsedAfter["no-wezterm"],
    };

    const filteredCommandArgs = commandArgs.filter((arg) => {
      // Filter out global options that appear after the command
      const globalOptions = [
        "--debug",
        "--verbose",
        "--help",
        "--version",
        "--no-wezterm",
      ];
      return !globalOptions.includes(arg);
    });

    if (globalOptions.debug) {
      setup({
        handlers: {
          console: new ConsoleHandler("DEBUG"),
        },
        loggers: {
          default: {
            level: "DEBUG",
            handlers: ["console"],
          },
        },
      });
    } else if (globalOptions.verbose) {
      setup({
        handlers: {
          console: new ConsoleHandler("INFO"),
        },
        loggers: {
          default: {
            level: "INFO",
            handlers: ["console"],
          },
        },
      });
    }

    const ctx = createContext(Deno.cwd());

    if (globalOptions.help) {
      showHelp();
      return;
    }

    if (globalOptions.version) {
      showVersion();
      return;
    }

    const command = commands[commandName];
    if (!command) {
      throw new Error(`Unknown command: ${commandName}`);
    }

    await command.execute(ctx, filteredCommandArgs, globalOptions);
  } catch (error) {
    // Use console.error here because we need to output to stderr regardless of logging setup
    console.error(
      red(`Error: ${error instanceof Error ? error.message : String(error)}`),
    );
    Deno.exit(1);
  }
}
