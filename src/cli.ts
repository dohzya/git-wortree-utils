// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { parseArgs } from "@std/cli/parse-args";
import { red } from "@std/fmt/colors";
import { setup } from "@std/log";
import { ConsoleHandler } from "@std/log/console-handler";
import {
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
  updateHook,
} from "./core.ts";
import type { Ctx } from "./ctx.ts";
import { withConfig, withLogLevel, withRepoInfo } from "./ctx.ts";
import { loadConfig } from "./core.ts";
import { detectRepo } from "./git.ts";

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
      console.log(cloneCommand.usage());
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
      console.log(initCommand.usage());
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
      console.log(convertCommand.usage());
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
      console.log(createCommand.usage());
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
          throw new Error(`Unknown option for open: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      console.log(openCommand.usage());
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
      console.log(removeCommand.usage());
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
      console.log(runCommand.usage());
      return;
    }

    // Handle arguments after -- separately
    let commandArgs = parsed._;
    if (parsed["--"] && parsed["--"].length > 0) {
      commandArgs = parsed["--"];
    }

    if (commandArgs.length === 0) {
      throw new Error("run requires a command");
    }

    // Reconstruct command string while preserving quotes for shell commands
    let commandString: string;
    if (commandArgs.length >= 2 && commandArgs[1] === "-c") {
      // Shell command with -c flag, preserve the command part in quotes
      const [shell, flag, ...cmdParts] = commandArgs;
      commandString = `${shell} ${flag} "${cmdParts.join(" ")}"`;
    } else {
      // Regular command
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
      console.log(listCommand.usage());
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
      console.log(hooksListCommand.usage());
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
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils hooks create after-open "echo 'Yo'"
    git-worktree-utils hooks create before-create "npm install"
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
      "--": true,
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for hooks create: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      console.log(hooksCreateCommand.usage());
      return;
    }

    if (parsed._.length < 2) {
      throw new Error("hooks create requires hook name and command");
    }

    const hookName = parsed._[0] as string;
    const command = parsed._.slice(1).join(" ");

    await createHook(ctx, hookName, command);
  },
};

const hooksUpdateCommand: CliCommand = {
  usage: () => `
hooks update <hook-name> <command>

Update an existing hook.

OPTIONS:
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils hooks update after-open "echo 'Updated message'"
`,

  execute: async (ctx, args, _globalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
      "--": true,
      unknown: (arg) => {
        if (arg.startsWith("-") && arg !== "--") {
          throw new Error(`Unknown option for hooks update: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      console.log(hooksUpdateCommand.usage());
      return;
    }

    if (parsed._.length < 2) {
      throw new Error("hooks update requires hook name and command");
    }

    const hookName = parsed._[0] as string;
    const command = parsed._.slice(1).join(" ");

    await updateHook(ctx, hookName, command);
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
      console.log(hooksDeleteCommand.usage());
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
      console.log(hooksExecuteCommand.usage());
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
    update <hook-name> <cmd>  Update an existing hook
    delete <hook-name>        Delete a hook
    execute <hook-name>       Execute a specific hook

OPTIONS:
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils hooks list
    git-worktree-utils hooks create after-open "echo 'Yo'"
    git-worktree-utils hooks update after-open "echo 'Updated'"
    git-worktree-utils hooks delete after-open
    git-worktree-utils hooks execute after-open
`,

  execute: async (ctx, args, globalOptions) => {
    // Parse only help option at the hooks level
    const parsed = parseArgs(args, {
      boolean: ["help"],
      stopEarly: true,
      unknown: (_arg) => {
        // Don't throw error for unknown options, let subcommands handle them
        return true;
      },
    });

    // Check for global help first
    if (globalOptions.help) {
      console.log(hooksCommand.usage());
      return;
    }

    if (parsed.help) {
      console.log(hooksCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error(
        "hooks requires a subcommand (list, create, update, delete, execute)",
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
      case "update":
        await hooksUpdateCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "delete":
        await hooksDeleteCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      case "execute":
        await hooksExecuteCommand.execute(ctx, subcommandArgs, globalOptions);
        break;
      default:
        throw new Error(
          `Unknown hooks subcommand: ${subcommand}. Valid subcommands are: list, create, update, delete, execute`,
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
      console.log(envCommand.usage());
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

const commands: Record<string, CliCommand> = {
  clone: cloneCommand,
  init: initCommand,
  convert: convertCommand,
  create: createCommand,
  delete: removeCommand,
  env: envCommand,
  hooks: hooksCommand,
  list: listCommand,
  open: openCommand,
  remove: removeCommand,
  run: runCommand,
};

function showHelp(): void {
  console.log(`
git-worktree-utils v${VERSION}

A CLI tool to manage Git worktrees with Wezterm integration.

USAGE:
    git-worktree-utils <COMMAND> [OPTIONS]

COMMANDS:
    clone <url> [path]           Clone a repository
        -b, --bare               Clone as bare repository
        -h, --help               Show help

    init [path]                  Initialize a new repository
        -b, --bare               Initialize as bare repository
        -h, --help               Show help

    convert                      Convert existing repository
        -b, --bare               Convert to bare repository
        --config-only            Only add git-worktree-utils configuration
        -h, --help               Show help

    env [variable-name]          Display worktree environment variables
        --shell <shell>          Output in shell format (sh, fish)
        --json                   Output in JSON format
        -w, --worktree <branch>  Specify worktree
        -h, --help               Show help

    create <branch>              Create a new worktree
        --from <branch>          Base branch to create from
        --path <path>            Custom path for worktree
        -f, --force              Force creation
        --no-wezterm            Disable Wezterm integration
        -h, --help               Show help

    hooks <subcommand>           Manage git-worktree-utils hooks
        list                     List all hooks
        create <hook> <cmd>      Create a new hook
        update <hook> <cmd>      Update an existing hook
        delete <hook>            Delete a hook
        execute <hook>           Execute a specific hook
        -h, --help               Show help

    list                         List all worktrees
        -j, --json               Output as JSON
        -h, --help               Show help

    open [branch]                Open worktree in Wezterm
        -c, --create             Create worktree if it doesn't exist
        --no-wezterm            Disable Wezterm integration
        -h, --help               Show help

    remove [branch]              Remove a worktree (current worktree if no branch specified)
    delete [branch]              Alias for remove
        -f, --force              Force removal
        -k, --keep-branch        Keep the branch
        -h, --help               Show help

    run <command>                Run command with worktree context
        -w, --worktree <branch>  Specify worktree
        -h, --help               Show help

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
  console.log(`git-worktree-utils v${VERSION}`);
}

export async function main(ctx: Ctx): Promise<void> {
  try {
    const args = Deno.args;

    if (args.length === 0) {
      showHelp();
      return;
    }

    // Separate global options from command arguments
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

    // Parse global options from before the command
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

    // Parse global options from after the command
    const globalParsedAfter = parseArgs(commandArgs, {
      boolean: ["help", "version", "verbose", "debug", "no-wezterm"],
      alias: { help: "h", version: "V", verbose: "v" },
      stopEarly: true,
      unknown: (_arg) => {
        // Don't throw error for unknown options, let the command handle them
        return true;
      },
    });

    // Merge global options (after takes precedence)
    const globalOptions: GlobalOptions = {
      help: globalParsedBefore.help || globalParsedAfter.help,
      version: globalParsedBefore.version || globalParsedAfter.version,
      verbose: globalParsedBefore.verbose || globalParsedAfter.verbose,
      debug: globalParsedBefore.debug || globalParsedAfter.debug,
      noWezterm: globalParsedBefore["no-wezterm"] ||
        globalParsedAfter["no-wezterm"],
    };

    // Filter out global options from command args
    const filteredCommandArgs = commandArgs.filter((arg) => {
      if (arg === "--help" || arg === "-h") return false;
      if (arg === "--version" || arg === "-V") return false;
      if (arg === "--verbose" || arg === "-v") return false;
      if (arg === "--debug") return false;
      if (arg === "--no-wezterm") return false;
      return true;
    });

    // Setup logging and enrich context
    let enrichedCtx = ctx;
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
      enrichedCtx = withLogLevel(enrichedCtx, "DEBUG");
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
      enrichedCtx = withLogLevel(enrichedCtx, "INFO");
    }

    if (globalOptions.help) {
      showHelp();
      return;
    }

    if (globalOptions.version) {
      showVersion();
      return;
    }

    // Execute command
    const command = commands[commandName];
    if (!command) {
      throw new Error(`Unknown command: ${commandName}`);
    }

    await command.execute(enrichedCtx, filteredCommandArgs, globalOptions);
  } catch (error) {
    console.error(
      red(`Error: ${error instanceof Error ? error.message : String(error)}`),
    );
    Deno.exit(1);
  }
}
