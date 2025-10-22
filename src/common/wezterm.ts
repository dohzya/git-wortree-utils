// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { $ } from "dax";
import type { Ctx } from "./ctx.ts";

export function isWezterm(): boolean {
  // For testing purposes, allow forcing WezTerm mode
  if (Deno.env.get("FORCE_WEZTERM") === "true") {
    return true;
  }
  return Deno.env.get("TERM_PROGRAM") === "WezTerm";
}

interface CreateTabOptions {
  readonly cwd?: string;
}

export async function createTab(
  ctx: Ctx,
  path: string,
  options: CreateTabOptions = {},
): Promise<string> {
  if (!isWezterm()) {
    throw new Error("Not running in Wezterm terminal");
  }

  const workingDir = options.cwd || path;
  const args = ["cli", "spawn", "--cwd", workingDir];

  ctx.logger.debug(`createTab called with path: ${path}`);
  ctx.logger.debug(`options: ${JSON.stringify(options, null, 2)}`);
  ctx.logger.debug(`workingDir: ${workingDir}`);
  ctx.logger.debug(`initial args: ${JSON.stringify(args)}`);

  // No additional command - just spawn with the working directory

  ctx.logger.debug(`final args: ${JSON.stringify(args)}`);
  ctx.logger.debug(`executing: wezterm ${args.join(" ")}`);

  const result = await $`wezterm ${args}`.stdout("piped");
  const paneId = result.stdout.trim();

  ctx.logger.debug(`paneId returned: ${paneId}`);

  return paneId;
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

export async function activatePane(paneId: string): Promise<void> {
  if (!isWezterm()) {
    throw new Error("Not running in Wezterm terminal");
  }

  await $`wezterm cli activate-pane --pane-id ${paneId}`;
}

export async function createAndActivateTab(
  ctx: Ctx,
  path: string,
  options: CreateTabOptions = {},
): Promise<void> {
  ctx.logger.debug(`createAndActivateTab called with path: ${path}`);
  ctx.logger.debug(
    `createAndActivateTab options: ${JSON.stringify(options, null, 2)}`,
  );
  const paneId = await createTab(ctx, path, { cwd: path });
  ctx.logger.debug(`createAndActivateTab - paneId received: ${paneId}`);

  // Wait a bit for the pane to be fully created
  await new Promise((resolve) => setTimeout(resolve, 1000));

  try {
    await activatePane(paneId);
    ctx.logger.debug(`createAndActivateTab - pane activated by ID`);
  } catch (error) {
    ctx.logger.debug(`Failed to activate by ID: ${error}`);
    ctx.logger.warn(
      `Pane created successfully but could not be activated automatically. You may need to switch to it manually.`,
    );
  }
}
