#!/usr/bin/env -S deno run --allow-run --allow-read --allow-write --allow-env

// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

async function main() {
  const args = Deno.args;

  if (args.length === 0) {
    console.error("Usage: mod.ts <hooks|worktree-utils> [args...]");
    Deno.exit(1);
  }

  const command = args[0];
  const remainingArgs = args.slice(1);

  if (command === "hooks") {
    const { main: hooksMain } = await import("./git-hooks.ts");
    // Set the remaining args as Deno.args for the imported module
    Object.defineProperty(Deno, "args", {
      value: remainingArgs,
      writable: false,
      configurable: false,
    });
    await hooksMain();
  } else if (command === "worktree-utils") {
    const { main: worktreesMain } = await import("./git-worktree-utils.ts");
    // Set the remaining args as Deno.args for the imported module
    Object.defineProperty(Deno, "args", {
      value: remainingArgs,
      writable: false,
      configurable: false,
    });
    await worktreesMain();
  } else {
    console.error(`Unknown command: ${command}`);
    console.error("Available commands: hooks, worktree-utils");
    Deno.exit(1);
  }
}

if (import.meta.main) {
  await main();
}
