// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { $ } from "dax";

export function isWezterm(): boolean {
  return Deno.env.get("TERM_PROGRAM") === "WezTerm";
}

interface CreateTabOptions {
  readonly cwd?: string;
  readonly command?: string;
}

export async function createTab(
  path: string,
  options: CreateTabOptions = {},
): Promise<void> {
  if (!isWezterm()) {
    throw new Error("Not running in Wezterm terminal");
  }

  const args = ["cli", "spawn", "--cwd", path];

  if (options.command) {
    args.push("--", ...options.command.split(" "));
  }

  await $`wezterm ${args}`;
}

export async function isWeztermAvailable(): Promise<boolean> {
  try {
    await $`wezterm --version`.quiet();
    return true;
  } catch {
    return false;
  }
}

export async function closeCurrentTab(): Promise<void> {
  if (!isWezterm()) {
    throw new Error("Not running in Wezterm terminal");
  }

  await $`wezterm cli kill-pane`;
}
