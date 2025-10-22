// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { parseArgs } from "@std/cli/parse-args";
import { printRaw } from "../common/core.ts";
import {
  detectRepo,
  getConfig,
  getCurrentWorktreePath,
  getHooksDir,
} from "../common/git.ts";
import {
  createHook,
  deleteHookSafe,
  disableHookSafe,
  editHook,
  enableHook,
  executeHookManual,
  getAllHookStatuses,
  showHook,
} from "./core.ts";
import type { Ctx } from "../common/ctx.ts";
import type { CliCommand, GlobalOptions } from "../common/cli.ts";

const listCommand: CliCommand = {
  usage: () => `
hooks list [OPTIONS]

List all hooks in the repository.

OPTIONS:
    --sample              Show only hooks that have samples
    --enabled             Show only enabled hooks
    --disabled            Show only disabled hooks
    -h, --help            Show help

EXAMPLES:
    git-hooks list
    git-hooks list --enabled
    git-hooks list --sample --disabled
`,

  execute: async (ctx: Ctx, args: string[], _globalOptions: GlobalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["sample", "enabled", "disabled", "help"],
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
          throw new Error(`Unknown option for hooks list: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(listCommand.usage());
      return;
    }

    const repoInfo = await detectRepo(ctx, Deno.cwd());
    ctx.logger.debug(`Detected repo: ${repoInfo.root}`);
    ctx.logger.debug(`Hooks directory: ${getHooksDir(repoInfo)}`);

    const statuses = await getAllHookStatuses(repoInfo);
    ctx.logger.debug(`Found ${statuses.length} hook statuses`);

    // Debug each hook status
    for (const status of statuses) {
      ctx.logger.debug(
        `Hook ${status.name}: enabled=${status.enabled}, disabled=${status.disabled}, conflicted=${status.conflicted}, hasSample=${status.hasSample}`,
      );
    }

    let filteredStatuses = statuses;

    // Apply filters
    if (parsed.sample) {
      filteredStatuses = filteredStatuses.filter((s) => s.hasSample);
    }

    if (parsed.enabled && parsed.disabled) {
      // If both specified, disabled takes precedence
      filteredStatuses = filteredStatuses.filter((s) => s.disabled);
    } else if (parsed.enabled) {
      filteredStatuses = filteredStatuses.filter((s) => s.enabled);
    } else if (parsed.disabled) {
      filteredStatuses = filteredStatuses.filter((s) => s.disabled);
    }

    if (filteredStatuses.length === 0) {
      printRaw("No hooks found");
      return;
    }

    printRaw("Hooks:");

    // Calculate maximum hook name width for alignment
    const maxNameWidth = Math.max(
      ...filteredStatuses.map((s) => s.name.length),
    );

    for (const status of filteredStatuses) {
      let state = "available";
      if (status.enabled) {
        state = "enabled";
      } else if (status.disabled) {
        state = "disabled";
      } else if (status.hasSample) {
        state = "sample-only";
      }

      if (status.conflicted) {
        state += " (conflicted)";
      }

      const paddedName = status.name.padEnd(maxNameWidth);
      printRaw(`  ${paddedName} ${state}`);
    }
  },
};

const enableCommand: CliCommand = {
  usage: () => `
hooks enable <hook-name> [OPTIONS]

Enable a hook.

OPTIONS:
    -f, --force           Force enable even if conflicted
    -h, --help            Show help

EXAMPLES:
    git-hooks enable post-update
    git-hooks enable post-update --force
`,

  execute: async (ctx: Ctx, args: string[]) => {
    const parsed = parseArgs(args, {
      boolean: ["force", "help"],
      alias: { force: "f", help: "h" },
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
          throw new Error(`Unknown option for hooks enable: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(enableCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error("hooks enable requires exactly one hook name");
    }

    if (parsed._.length > 1) {
      throw new Error(
        "hooks enable accepts at most 1 positional argument (hook name)",
      );
    }

    const hookName = parsed._[0] as string;
    const repoInfo = await detectRepo(ctx, Deno.cwd());

    await enableHook(hookName, repoInfo, parsed.force);
    ctx.logger.info(`Enabled hook ${hookName}`);
  },
};

const disableCommand: CliCommand = {
  usage: () => `
hooks disable <hook-name> [OPTIONS]

Disable a hook.

OPTIONS:
    -f, --force           Force disable even if conflicted
    -h, --help            Show help

EXAMPLES:
    git-hooks disable post-update
    git-hooks disable post-update --force
`,

  execute: async (ctx: Ctx, args: string[]) => {
    const parsed = parseArgs(args, {
      boolean: ["force", "help"],
      alias: { force: "f", help: "h" },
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
          throw new Error(`Unknown option for hooks disable: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(disableCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error("hooks disable requires exactly one hook name");
    }

    if (parsed._.length > 1) {
      throw new Error(
        "hooks disable accepts at most 1 positional argument (hook name)",
      );
    }

    const hookName = parsed._[0] as string;
    const repoInfo = await detectRepo(ctx, Deno.cwd());

    await disableHookSafe(hookName, repoInfo);
    ctx.logger.info(`Disabled hook ${hookName}`);
  },
};

const deleteCommand: CliCommand = {
  usage: () => `
hooks delete <hook-name> [OPTIONS]

Delete a hook.

OPTIONS:
    -f, --force           Force delete even if enabled or conflicted
    -h, --help            Show help

EXAMPLES:
    git-hooks delete post-update
    git-hooks delete post-update --force
`,

  execute: async (ctx: Ctx, args: string[]) => {
    const parsed = parseArgs(args, {
      boolean: ["force", "help"],
      alias: { force: "f", help: "h" },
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
          throw new Error(`Unknown option for hooks delete: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(deleteCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error("hooks delete requires exactly one hook name");
    }

    if (parsed._.length > 1) {
      throw new Error(
        "hooks delete accepts at most 1 positional argument (hook name)",
      );
    }

    const hookName = parsed._[0] as string;
    const repoInfo = await detectRepo(ctx, Deno.cwd());

    await deleteHookSafe(hookName, repoInfo, parsed.force);
    ctx.logger.info(`Deleted hook ${hookName}`);
  },
};

const executeCommand: CliCommand = {
  usage: () => `
hooks execute <hook-name> [OPTIONS]

Execute a hook.

OPTIONS:
    -f, --force           Execute even if disabled
    -h, --help            Show help

EXAMPLES:
    git-hooks execute post-update
    git-hooks execute post-update --force
`,

  execute: async (ctx: Ctx, args: string[]) => {
    const parsed = parseArgs(args, {
      boolean: ["force", "help"],
      alias: { force: "f", help: "h" },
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
          throw new Error(`Unknown option for hooks execute: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(executeCommand.usage());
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
    const currentPath = await getCurrentWorktreePath(Deno.cwd());

    // Create a minimal worktree info for the current context
    const worktreeInfo = {
      path: currentPath,
      branch: "unknown", // We don't need this for hook execution
      isMain: false,
    };

    await executeHookManual(
      hookName,
      worktreeInfo,
      repoInfo,
      currentPath,
      parsed.force,
    );
    ctx.logger.info(`Executed hook ${hookName}`);
  },
};

const showCommand: CliCommand = {
  usage: () => `
hooks show <hook-name> [OPTIONS]

Show the content of a hook.

OPTIONS:
    -h, --help            Show help

EXAMPLES:
    git-hooks show post-update
`,

  execute: async (ctx: Ctx, args: string[], _globalOptions: GlobalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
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
          throw new Error(`Unknown option for hooks show: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(showCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error("hooks show requires exactly one hook name");
    }

    if (parsed._.length > 1) {
      throw new Error(
        "hooks show accepts at most 1 positional argument (hook name)",
      );
    }

    const hookName = parsed._[0] as string;
    const repoInfo = await detectRepo(ctx, Deno.cwd());

    const content = await showHook(hookName, repoInfo);

    // Check if output is going to a terminal
    const isTTY = Deno.stdout.isTerminal();

    if (isTTY) {
      // Use pager for terminal output
      const pager = Deno.env.get("PAGER") ||
        await getConfig("core.pager", {}, Deno.cwd()) ||
        await getConfig("hooks.pager", {}, Deno.cwd()) ||
        "less";

      const command = new Deno.Command(pager, {
        stdin: "piped",
        stdout: "inherit",
        stderr: "inherit",
      });

      const process = command.spawn();
      const writer = process.stdin.getWriter();
      await writer.write(new TextEncoder().encode(content));
      await writer.close();
      await process.status;
    } else {
      // Direct output for non-terminal
      printRaw(content);
    }
  },
};

const editCommand: CliCommand = {
  usage: () => `
hooks edit <hook-name> [OPTIONS]

Edit a hook using the configured editor.

OPTIONS:
    -e, --editor <editor> Specify editor to use (overrides config)
    -h, --help            Show help

EXAMPLES:
    git-hooks edit post-update
    git-hooks edit post-update --editor vim
`,

  execute: async (ctx: Ctx, args: string[], _globalOptions: GlobalOptions) => {
    const parsed = parseArgs(args, {
      string: ["editor"],
      boolean: ["help"],
      alias: { editor: "e", help: "h" },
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
          throw new Error(`Unknown option for hooks edit: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(editCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error("hooks edit requires exactly one hook name");
    }

    if (parsed._.length > 1) {
      throw new Error(
        "hooks edit accepts at most 1 positional argument (hook name)",
      );
    }

    const hookName = parsed._[0] as string;
    const repoInfo = await detectRepo(ctx, Deno.cwd());

    await editHook(ctx, hookName, repoInfo, parsed.editor);
    ctx.logger.info(`Edited hook ${hookName}`);
  },
};

const createCommand: CliCommand = {
  usage: () => `
hooks create <hook-name> [OPTIONS]

Create a new hook with a bash shebang.

OPTIONS:
    -e, --edit            Edit the hook after creation
    --editor <editor>     Specify editor to use when editing (requires --edit)
    -f, --force           Force create even if hook already exists
    -h, --help            Show help

EXAMPLES:
    git-hooks create post-update
    git-hooks create post-update --force
    git-hooks create post-update --edit
`,

  execute: async (ctx: Ctx, args: string[], _globalOptions: GlobalOptions) => {
    const parsed = parseArgs(args, {
      string: ["editor"],
      boolean: ["force", "edit", "help"],
      alias: { force: "f", edit: "e", help: "h" },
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
          throw new Error(`Unknown option for hooks create: ${arg}`);
        }
        return true;
      },
    });

    if (parsed.help) {
      printRaw(createCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error("hooks create requires exactly one hook name");
    }

    if (parsed._.length > 1) {
      throw new Error(
        "hooks create accepts at most 1 positional argument (hook name)",
      );
    }

    const hookName = parsed._[0] as string;
    const repoInfo = await detectRepo(ctx, Deno.cwd());

    await createHook(hookName, repoInfo, parsed.force);
    ctx.logger.info(`Created hook ${hookName}`);

    if (parsed.edit) {
      await editHook(ctx, hookName, repoInfo, parsed.editor);
    }
  },
};

const hooksCommand: CliCommand = {
  usage: () => `
hooks <subcommand>

Manage git hooks.

SUBCOMMANDS:
    list                   List all hooks
    show <hook-name>       Show hook content
    edit <hook-name>       Edit a hook
    create <hook-name>     Create a new hook
    enable <hook-name>     Enable a hook
    disable <hook-name>    Disable a hook
    delete <hook-name>     Delete a hook
    execute <hook-name>    Execute a hook
    help                   Show help

OPTIONS:
    -h, --help            Show help

EXAMPLES:
    git-hooks list
    git-hooks show post-update
    git-hooks edit post-update
    git-hooks create post-update
    git-hooks enable post-update
    git-hooks disable post-update
    git-hooks delete post-update
    git-hooks execute post-update
`,

  execute: async (ctx: Ctx, args: string[], _globalOptions: GlobalOptions) => {
    const parsed = parseArgs(args, {
      boolean: ["help"],
      stopEarly: true,
      unknown: (_arg) => {
        return true;
      },
    });

    if (_globalOptions.help || parsed.help) {
      printRaw(hooksCommand.usage());
      return;
    }

    if (parsed._.length === 0) {
      throw new Error(
        "hooks requires a subcommand (list, show, edit, create, enable, disable, delete, execute)",
      );
    }

    const subcommand = parsed._[0] as string;
    const subcommandArgs = parsed._.slice(1).map(String);

    switch (subcommand) {
      case "list":
        await listCommand.execute(ctx, subcommandArgs, _globalOptions);
        break;
      case "show":
        await showCommand.execute(ctx, subcommandArgs, _globalOptions);
        break;
      case "edit":
        await editCommand.execute(ctx, subcommandArgs, _globalOptions);
        break;
      case "create":
        await createCommand.execute(ctx, subcommandArgs, _globalOptions);
        break;
      case "enable":
        await enableCommand.execute(ctx, subcommandArgs, _globalOptions);
        break;
      case "disable":
        await disableCommand.execute(
          ctx,
          subcommandArgs,
          _globalOptions,
        );
        break;
      case "delete":
        await deleteCommand.execute(ctx, subcommandArgs, _globalOptions);
        break;
      case "execute":
        await executeCommand.execute(
          ctx,
          subcommandArgs,
          _globalOptions,
        );
        break;
      case "help":
        if (subcommandArgs.length === 0) {
          printRaw(hooksCommand.usage());
        } else {
          const helpSubcommand = subcommandArgs[0];
          const hooksSubcommands: Record<string, CliCommand> = {
            list: listCommand,
            show: showCommand,
            edit: editCommand,
            create: createCommand,
            enable: enableCommand,
            disable: disableCommand,
            delete: deleteCommand,
            execute: executeCommand,
          };

          const subcommand = hooksSubcommands[helpSubcommand];
          if (!subcommand) {
            throw new Error(
              `Unknown hooks subcommand: ${helpSubcommand}. Valid subcommands are: list, show, edit, create, enable, disable, delete, execute`,
            );
          }

          printRaw(subcommand.usage());
        }
        break;
      default:
        throw new Error(
          `Unknown hooks subcommand: ${subcommand}. Valid subcommands are: list, show, edit, create, enable, disable, delete, execute, help`,
        );
    }
  },
};

export { hooksCommand };
