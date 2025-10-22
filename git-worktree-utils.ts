#!/usr/bin/env -S deno run --allow-run --allow-read --allow-write --allow-env

// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { parseGlobalOptions, showVersion } from "./src/common/cli.ts";
import { worktreesCommand } from "./src/worktrees/cli.ts";
import { createContext } from "./src/common/ctx.ts";
import { setup } from "@std/log";
import { ConsoleHandler } from "@std/log/console-handler";

export async function main() {
  const args = Deno.args;

  if (args.length === 0) {
    console.error("git-worktree-utils requires a subcommand");
    console.error("Run 'git-worktree-utils help' for usage information");
    Deno.exit(1);
  }

  const { args: remainingArgs, globalOptions } = parseGlobalOptions(args);

  if (globalOptions.version) {
    showVersion();
    return;
  }

  // Configure logging based on global options BEFORE creating context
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

  const ctx = createContext(Deno.cwd(), {
    command: "git-worktree-utils",
    options: globalOptions,
  });

  try {
    await worktreesCommand.execute(ctx, remainingArgs, globalOptions);
  } catch (error) {
    ctx.logger.error(
      error instanceof Error ? error.message : String(error),
    );
    Deno.exit(1);
  }
}

if (import.meta.main) {
  await main();
}
