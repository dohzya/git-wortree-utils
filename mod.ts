#!/usr/bin/env -S deno run --allow-run --allow-read --allow-write --allow-env

// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { main } from "./src/cli.ts";
import { createContext } from "./src/ctx.ts";

if (import.meta.main) {
  const ctx = createContext(Deno.cwd());
  await main(ctx);
}
