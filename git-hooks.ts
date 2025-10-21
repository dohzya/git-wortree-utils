#!/usr/bin/env -S deno run --allow-run --allow-read --allow-write --allow-env

// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { parseGlobalOptions, showVersion } from "./src/common/cli.ts";
import { hooksCommand } from "./src/hooks/cli.ts";
import { createContext } from "./src/ctx.ts";

async function main() {
  const args = Deno.args;

  if (args.length === 0) {
    console.error("git-hooks requires a subcommand");
    console.error("Run 'git-hooks help' for usage information");
    Deno.exit(1);
  }

  const { args: remainingArgs, globalOptions } = parseGlobalOptions(args);

  if (globalOptions.version) {
    showVersion();
    return;
  }

  const ctx = createContext(Deno.cwd(), {
    command: "git-hooks",
    options: globalOptions,
  });

  try {
    await hooksCommand.execute(ctx, remainingArgs, globalOptions);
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
