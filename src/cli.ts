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
  type CreateOptions as _CreateOptions,
  init,
  list,
  open,
  remove,
  type RemoveOptions as _RemoveOptions,
  run,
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

interface CloneCommand {
  readonly command: "clone";
  readonly url: string;
  readonly path?: string;
  readonly bare?: boolean;
}

interface InitCommand {
  readonly command: "init";
  readonly path?: string;
  readonly bare?: boolean;
  readonly project?: string;
}

interface ConvertCommand {
  readonly command: "convert";
  readonly bare?: boolean;
  readonly configOnly?: boolean;
  readonly project?: string;
  readonly dryRun?: boolean;
}

interface CreateCommand {
  readonly command: "create";
  readonly branch: string;
  readonly from?: string;
  readonly path?: string;
  readonly force?: boolean;
  readonly noWezterm?: boolean;
  readonly dryRun?: boolean;
}

interface ListCommand {
  readonly command: "list";
  readonly json?: boolean;
}

interface OpenCommand {
  readonly command: "open";
  readonly branch?: string;
  readonly create?: boolean;
  readonly noWezterm?: boolean;
}

interface RemoveCommand {
  readonly command: "remove";
  readonly branch?: string;
  readonly force?: boolean;
  readonly keepBranch?: boolean;
  readonly dryRun?: boolean;
}

interface RunCommand {
  readonly command: "run";
  readonly commandToRun: string;
  readonly worktree?: string;
}

type Command =
  | CloneCommand
  | InitCommand
  | ConvertCommand
  | CreateCommand
  | ListCommand
  | OpenCommand
  | RemoveCommand
  | RunCommand;

const VERSION = "0.1.0";

function validateUnknownOptions(
  args: string[],
  knownOptions: string[],
  commandName: string,
): void {
  const unknownOptions: string[] = [];

  for (const arg of args) {
    if (arg.startsWith("--")) {
      const optionName = arg.substring(2);
      if (!knownOptions.includes(optionName)) {
        unknownOptions.push(arg);
      }
    } else if (arg.startsWith("-") && arg.length > 1) {
      const shortOption = arg.substring(1);
      if (!knownOptions.includes(shortOption)) {
        unknownOptions.push(arg);
      }
    }
  }

  if (unknownOptions.length > 0) {
    throw new Error(
      `Unknown option${
        unknownOptions.length > 1 ? "s" : ""
      } for ${commandName}: ${unknownOptions.join(", ")}`,
    );
  }
}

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

    create <branch>              Create a new worktree
        --from <branch>          Base branch to create from
        --path <path>            Custom path for worktree
        -f, --force              Force creation
        --no-wezterm            Disable Wezterm integration
        -h, --help               Show help

    list                         List all worktrees
        -j, --json               Output as JSON
        -h, --help               Show help

    open [branch]                Open worktree in Wezterm
        -c, --create             Create worktree if it doesn't exist
        --no-wezterm            Disable Wezterm integration
        -h, --help               Show help

    remove [branch]              Remove a worktree (current worktree if no branch specified)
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

function parseCommand(
  commandName: string,
  commandArgs: string[],
): Command | null {
  switch (commandName) {
    case "clone": {
      if (commandArgs.length === 0) {
        throw new Error("clone requires a URL");
      }

      const parsed = parseArgs(commandArgs, {
        boolean: ["bare", "help"],
        string: ["path"],
        alias: { bare: "b" },
      });

      if (parsed.help) {
        console.log(`
clone <url> [path]

Clone a repository.

OPTIONS:
    -b, --bare               Clone as bare repository
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils clone https://github.com/user/repo.git
    git-worktree-utils clone --bare https://github.com/user/repo.git my-project
`);
        return null;
      }

      return {
        command: "clone",
        url: parsed._[0] as string,
        path: parsed.path,
        bare: parsed.bare,
      };
    }

    case "init": {
      const parsed = parseArgs(commandArgs, {
        boolean: ["bare", "help"],
        string: ["path", "project"],
        alias: { b: "bare" },
      });

      if (parsed.help) {
        console.log(`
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
`);
        return null;
      }

      return {
        command: "init",
        path: parsed._[0] as string || parsed.path,
        bare: parsed.bare,
        project: parsed.project,
      };
    }

    case "convert": {
      const parsed = parseArgs(commandArgs, {
        boolean: ["bare", "help", "configOnly", "dryRun"],
        string: ["name"],
        alias: { bare: "b", configOnly: "config-only", dryRun: "dry-run" },
      });

      if (parsed.help) {
        console.log(`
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
`);
        return null;
      }

      return {
        command: "convert",
        bare: parsed.bare,
        configOnly: parsed.configOnly,
        project: parsed.name,
        dryRun: parsed.dryRun,
      };
    }

    case "create": {
      if (commandArgs.length === 0) {
        throw new Error("create requires a branch name");
      }

      const parsed = parseArgs(commandArgs, {
        boolean: ["force", "help", "no-wezterm", "dryRun"],
        string: ["from", "path"],
        alias: { force: "f", dryRun: "dry-run" },
      });

      // Validate create command options
      validateUnknownOptions(
        commandArgs,
        ["force", "f", "help", "h", "no-wezterm", "dry-run", "from", "path"],
        "create",
      );

      if (parsed.help) {
        console.log(`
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
`);
        return null;
      }

      return {
        command: "create",
        branch: parsed._[0] as string,
        from: parsed.from,
        path: parsed.path,
        force: parsed.force,
        noWezterm: parsed["no-wezterm"],
        dryRun: parsed.dryRun,
      };
    }

    case "list": {
      const parsed = parseArgs(commandArgs, {
        boolean: ["json", "help"],
        alias: { json: "j" },
      });

      // Validate list command options
      validateUnknownOptions(
        commandArgs,
        ["json", "j", "help", "h"],
        "list",
      );

      if (parsed.help) {
        console.log(`
list

List all worktrees.

OPTIONS:
    -j, --json               Output as JSON
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils list
    git-worktree-utils list --json
`);
        return null;
      }

      return {
        command: "list",
        json: parsed.json,
      };
    }

    case "open": {
      const parsed = parseArgs(commandArgs, {
        boolean: ["create", "help", "no-wezterm"],
        string: ["branch"],
        alias: { create: "c" },
      });

      // Validate open command options
      validateUnknownOptions(
        commandArgs,
        ["create", "c", "help", "h", "no-wezterm", "branch"],
        "open",
      );

      if (parsed.help) {
        console.log(`
open [branch]

Open worktree in Wezterm.

OPTIONS:
    -c, --create             Create worktree if it doesn't exist
    --no-wezterm            Disable Wezterm integration
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils open feature/new-feature
    git-worktree-utils open -c feature/new-feature
`);
        return null;
      }

      return {
        command: "open",
        branch: parsed._[0] as string,
        create: parsed.create,
        noWezterm: parsed["no-wezterm"],
      };
    }

    case "remove": {
      const parsed = parseArgs(commandArgs, {
        boolean: ["force", "keep-branch", "help", "dryRun"],
        alias: { force: "f", "keep-branch": "k", dryRun: "dry-run" },
      });

      // Validate remove command options
      validateUnknownOptions(
        commandArgs,
        ["force", "f", "keep-branch", "k", "help", "h", "dry-run"],
        "remove",
      );

      if (parsed.help) {
        console.log(`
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
`);
        return null;
      }

      return {
        command: "remove",
        branch: parsed._[0] as string | undefined,
        force: parsed.force,
        keepBranch: parsed["keep-branch"],
        dryRun: parsed.dryRun,
      };
    }

    case "run": {
      if (commandArgs.length === 0) {
        throw new Error("run requires a command");
      }

      const parsed = parseArgs(commandArgs, {
        boolean: ["help"],
        string: ["worktree"],
        alias: { worktree: "w" },
      });

      if (parsed.help) {
        console.log(`
run <command>

Run command with worktree context.

OPTIONS:
    -w, --worktree <branch>  Specify worktree
    -h, --help               Show help

EXAMPLES:
    git-worktree-utils run "npm install"
    git-worktree-utils run -w feature/new-feature "npm test"
`);
        return null;
      }

      return {
        command: "run",
        commandToRun: parsed._.join(" "),
        worktree: parsed.worktree,
      };
    }

    default:
      throw new Error(`Unknown command: ${commandName}`);
  }
}

async function executeCommand(
  ctx: Ctx,
  command: Command,
  globalOptions: GlobalOptions,
): Promise<void> {
  if (globalOptions.debug) {
    ctx.logger.debug(`Executing command: ${command.command}`);
    ctx.logger.debug(`Command options: ${JSON.stringify(command, null, 2)}`);
  }

  switch (command.command) {
    case "clone":
      await clone(ctx, command.url, { bare: command.bare, path: command.path });
      break;
    case "init":
      await init(ctx, {
        bare: command.bare,
        path: command.path,
        project: command.project,
      });
      break;
    case "convert": {
      const repoInfo = await detectRepo(ctx);
      const enrichedCtx = withRepoInfo(ctx, repoInfo);
      await convert(enrichedCtx, {
        bare: command.bare,
        configOnly: command.configOnly,
        project: command.project,
        dryRun: command.dryRun,
      });
      break;
    }
    case "create": {
      const repoInfo = await detectRepo(ctx);
      const config = await loadConfig(repoInfo);
      const enrichedCtx = withConfig(withRepoInfo(ctx, repoInfo), config);
      await create(enrichedCtx, command.branch, {
        from: command.from,
        path: command.path,
        force: command.force,
        noWezterm: command.noWezterm,
        dryRun: command.dryRun,
      });
      break;
    }
    case "list":
      await list(ctx, { json: command.json });
      break;
    case "open": {
      if (command.branch) {
        const repoInfo = await detectRepo(ctx);
        const config = await loadConfig(repoInfo);
        const enrichedCtx = withConfig(withRepoInfo(ctx, repoInfo), config);
        await open(enrichedCtx, command.branch, {
          create: command.create,
          noWezterm: command.noWezterm,
        });
      } else {
        // TODO: Implement interactive selector
        throw new Error("Interactive selector not yet implemented");
      }
      break;
    }
    case "remove": {
      const repoInfo = await detectRepo(ctx);
      const config = await loadConfig(repoInfo);
      const enrichedCtx = withConfig(withRepoInfo(ctx, repoInfo), config);
      await remove(enrichedCtx, command.branch, {
        force: command.force,
        keepBranch: command.keepBranch,
        dryRun: command.dryRun,
      });
      break;
    }
    case "run": {
      const repoInfo = await detectRepo(ctx);
      const config = await loadConfig(repoInfo);
      const enrichedCtx = withConfig(withRepoInfo(ctx, repoInfo), config);
      await run(enrichedCtx, command.commandToRun, {
        worktree: command.worktree,
      });
      break;
    }
  }
}

export async function main(ctx: Ctx): Promise<void> {
  try {
    const args = Deno.args;

    if (args.length === 0) {
      showHelp();
      return;
    }

    // Separate global options from command arguments
    const commands = [
      "clone",
      "init",
      "convert",
      "create",
      "list",
      "open",
      "remove",
      "run",
    ];

    let commandIndex = -1;
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (commands.includes(arg)) {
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

    // Parse global options
    const globalParsed = parseArgs(globalArgs, {
      boolean: ["help", "version", "verbose", "debug", "no-wezterm"],
      alias: { help: "h", version: "V", verbose: "v" },
    });

    // Validate global options
    if (globalArgs.length > 0) {
      validateUnknownOptions(
        globalArgs,
        ["help", "h", "version", "V", "verbose", "v", "debug", "no-wezterm"],
        "global options",
      );
    }

    const globalOptions: GlobalOptions = {
      help: globalParsed.help,
      version: globalParsed.version,
      verbose: globalParsed.verbose,
      debug: globalParsed.debug,
      noWezterm: globalParsed["no-wezterm"],
    };

    // Setup logging and enrich context
    let enrichedCtx = ctx;
    if (globalOptions.debug) {
      await setup({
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
      await setup({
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

    // Parse command-specific arguments
    const command = parseCommand(commandName, commandArgs);
    if (!command) {
      return;
    }

    // Execute command
    await executeCommand(enrichedCtx, command, globalOptions);
  } catch (error) {
    console.error(
      red(`Error: ${error instanceof Error ? error.message : String(error)}`),
    );
    Deno.exit(1);
  }
}
