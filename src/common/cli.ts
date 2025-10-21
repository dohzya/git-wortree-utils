// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { parseArgs } from "@std/cli/parse-args";
import { printRaw } from "./core.ts";

export interface CliCommand {
  usage: () => string;
  execute: (
    ctx: import("../ctx.ts").Ctx,
    args: string[],
    globalOptions: GlobalOptions,
  ) => Promise<void>;
}

export interface GlobalOptions {
  help: boolean;
  version: boolean;
  verbose: boolean;
  debug: boolean;
}

export function parseGlobalOptions(args: string[]): {
  args: string[];
  globalOptions: {
    help: boolean;
    version: boolean;
    verbose: boolean;
    debug: boolean;
  };
} {
  const parsed = parseArgs(args, {
    boolean: ["help", "version", "verbose", "debug"],
    alias: { help: "h", version: "v", verbose: "V" },
    stopEarly: true,
    unknown: (arg) => {
      if (arg.startsWith("-") && arg !== "--") {
        throw new Error(`Unknown global option: ${arg}`);
      }
      return true;
    },
  });

  // Check for --debug anywhere in the args
  const hasDebug = args.includes("--debug");

  return {
    args: parsed._.map(String),
    globalOptions: {
      help: parsed.help || false,
      version: parsed.version || false,
      verbose: parsed.verbose || false,
      debug: parsed.debug || hasDebug,
    },
  };
}

export function showHelp(command: CliCommand): void {
  printRaw(command.usage());
}

export function showVersion(): void {
  printRaw("git-worktree-utils 1.0.0");
}
