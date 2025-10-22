// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { join, relative, resolve } from "@std/path";
import type { Ctx } from "../common/ctx.ts";
import {
  branchExists,
  createWorktree,
  deleteBranch,
  detectRepo,
  executeGitWorktreeCommand,
  getCurrentBranch,
  getCurrentWorktreePath,
  getWorktrees,
  remoteBranchExists,
  removeWorktree,
} from "../common/git.ts";
import { executeHookSafe } from "../hooks/core.ts";
import type { RepoInfo } from "../common/git.ts";

export interface CreateWorktreeOptions {
  readonly from?: string;
  readonly path?: string;
  readonly force?: boolean;
  readonly open?: boolean;
}

export interface RemoveWorktreeOptions {
  readonly force?: boolean;
  readonly keepBranch?: boolean;
}

async function calculateWorktreePath(
  branch: string,
  repoInfo: RepoInfo,
): Promise<string> {
  const currentPath = await getCurrentWorktreePath(repoInfo.mainPath);
  const relativePath = relative(currentPath, repoInfo.root);
  return resolve(join(relativePath || "../", branch));
}

export async function addWorktree(
  ctx: Ctx,
  branch: string,
  options: CreateWorktreeOptions = {},
): Promise<void> {
  const { from, path, force = false, open = false } = options;

  ctx.logger.debug(`Creating worktree for branch: ${branch}`);
  ctx.logger.debug(`Options: ${JSON.stringify(options, null, 2)}`);

  const repoInfo = await detectRepo(ctx, Deno.cwd());

  let baseBranch = from;
  if (!baseBranch) {
    const currentBranch = await getCurrentBranch(repoInfo.mainPath);
    baseBranch = currentBranch || repoInfo.mainBranch;
  }

  ctx.logger.debug(`Base branch: ${baseBranch}`);
  const localExists = await branchExists(branch, repoInfo.mainPath);
  const remoteExists = await remoteBranchExists(branch, repoInfo.mainPath);

  if (from && localExists) {
    throw new Error(
      `Branch ${branch} already exists locally and upstream branch specified`,
    );
  }

  const worktreePath = path
    ? resolve(path)
    : await calculateWorktreePath(branch, repoInfo);

  // Check if worktree already exists
  const existingWorktrees = await getWorktrees(ctx, Deno.cwd());
  const existingWorktree = existingWorktrees.find((wt) =>
    wt.path === worktreePath
  );
  if (existingWorktree && !force) {
    throw new Error(
      `Worktree already exists at ${worktreePath} for branch ${existingWorktree.branch}. Use --force to overwrite.`,
    );
  }

  const currentPath = await getCurrentWorktreePath(repoInfo.mainPath);

  // Execute pre-add-worktree hook
  try {
    const currentWorktree = await getWorktrees(ctx, Deno.cwd()).then(
      (wts) => wts.find((wt) => wt.path === currentPath),
    );
    if (currentWorktree) {
      await executeHookSafe(
        "pre-add-worktree",
        currentWorktree,
        repoInfo,
        currentPath,
      );
    }
  } catch (error) {
    ctx.logger.warn(`Pre-add-worktree hook failed: ${error}`);
  }

  if (localExists) {
    ctx.logger.debug(`Creating worktree for existing branch ${branch}`);
    await createWorktree(ctx, branch, {
      path: worktreePath,
      force,
    }, repoInfo.mainPath);
  } else if (remoteExists) {
    ctx.logger.debug(`Creating tracking branch from origin/${branch}`);
    await createWorktree(ctx, branch, {
      from: `origin/${branch}`,
      path: worktreePath,
      force,
    }, repoInfo.mainPath);
  } else {
    ctx.logger.debug(`Creating branch from ${baseBranch}`);
    await createWorktree(ctx, branch, {
      from: baseBranch,
      path: worktreePath,
      force,
    }, repoInfo.mainPath);
  }

  // Execute post-add-worktree hook
  try {
    const newWorktree = await getWorktrees(ctx, Deno.cwd()).then((wts) =>
      wts.find((wt) => wt.path === worktreePath)
    );
    if (newWorktree) {
      await executeHookSafe(
        "post-add-worktree",
        newWorktree,
        repoInfo,
        worktreePath,
      );
    }
  } catch (error) {
    ctx.logger.warn(`Post-add-worktree hook failed: ${error}`);
  }

  ctx.logger.info(`Created worktree ${branch} at ${worktreePath}`);

  // Open the worktree if requested
  if (open) {
    try {
      await openWorktree(ctx, worktreePath);
    } catch (error) {
      ctx.logger.warn(`Failed to open worktree: ${error}`);
    }
  }
}

export async function openWorktree(
  ctx: Ctx,
  path: string,
  options: { dryRun?: boolean } = {},
): Promise<void> {
  ctx.logger.debug(`Opening worktree at: ${path}`);

  // Check if we're in Wezterm
  const { isWezterm } = await import("../common/wezterm.ts");
  if (!isWezterm()) {
    ctx.logger.warn("Opening worktrees is only supported in Wezterm");
    return;
  }

  try {
    // Import the WezTerm functions
    const { createAndActivateTab, isWeztermAvailable } = await import(
      "../common/wezterm.ts"
    );

    ctx.logger.debug(`Checking WezTerm conditions`);
    ctx.logger.debug(`isWezterm(): ${isWezterm()}`);

    const weztermAvailable = await isWeztermAvailable();
    ctx.logger.debug(`isWeztermAvailable(): ${weztermAvailable}`);

    if (isWezterm() && weztermAvailable) {
      // Get the Git repository root to resolve the path correctly
      const repoInfo = await detectRepo(ctx, Deno.cwd());
      const absolutePath = resolve(repoInfo.root, path);
      ctx.logger.debug(`Creating and activating tab for path: ${path}`);
      ctx.logger.debug(`Repository root: ${repoInfo.root}`);
      ctx.logger.debug(`Resolved to absolute path: ${absolutePath}`);

      if (options.dryRun) {
        ctx.logger.info(
          `[DRY-RUN] Would execute: wezterm cli spawn --cwd ${absolutePath}`,
        );
        ctx.logger.info(
          `[DRY-RUN] Would then execute: wezterm cli activate-pane --pane-id <pane-id>`,
        );
        return;
      }

      await createAndActivateTab(ctx, absolutePath);
      ctx.logger.info(`Opened worktree at ${absolutePath}`);
    } else {
      ctx.logger.warn("WezTerm not available or not running in WezTerm");
    }
  } catch (error) {
    ctx.logger.error(`Failed to open worktree: ${error}`);
    throw error;
  }
}

export async function listWorktrees(ctx: Ctx): Promise<void> {
  ctx.logger.debug("Listing worktrees");

  const worktrees = await getWorktrees(ctx, Deno.cwd());

  ctx.logger.info("Worktrees:");
  for (const worktree of worktrees) {
    const marker = worktree.isMain ? " (main)" : "";
    ctx.logger.info(`  ${worktree.branch}${marker}: ${worktree.path}`);
  }
}

export async function lockWorktree(
  ctx: Ctx,
  path: string,
): Promise<void> {
  const repoInfo = await detectRepo(ctx, Deno.cwd());

  // Execute pre-lock-worktree hook
  try {
    const worktrees = await getWorktrees(ctx, Deno.cwd());
    const worktree = worktrees.find((wt) => wt.path === path);
    if (worktree) {
      await executeHookSafe(
        "pre-lock-worktree",
        worktree,
        repoInfo,
        path,
      );
    }
  } catch (error) {
    ctx.logger.warn(`Pre-lock-worktree hook failed: ${error}`);
  }

  await executeGitWorktreeCommand(["lock", path], Deno.cwd());

  // Execute post-lock-worktree hook
  try {
    const worktrees = await getWorktrees(ctx, Deno.cwd());
    const worktree = worktrees.find((wt) => wt.path === path);
    if (worktree) {
      await executeHookSafe(
        "post-lock-worktree",
        worktree,
        repoInfo,
        path,
      );
    }
  } catch (error) {
    ctx.logger.warn(`Post-lock-worktree hook failed: ${error}`);
  }

  ctx.logger.info(`Locked worktree at ${path}`);
}

export async function moveWorktree(
  ctx: Ctx,
  path: string,
  newPath: string,
): Promise<void> {
  const repoInfo = await detectRepo(ctx, Deno.cwd());

  // Execute pre-move-worktree hook
  try {
    const worktrees = await getWorktrees(ctx, Deno.cwd());
    const worktree = worktrees.find((wt) => wt.path === path);
    if (worktree) {
      await executeHookSafe(
        "pre-move-worktree",
        worktree,
        repoInfo,
        path,
      );
    }
  } catch (error) {
    ctx.logger.warn(`Pre-move-worktree hook failed: ${error}`);
  }

  await executeGitWorktreeCommand(["move", path, newPath], Deno.cwd());

  // Execute post-move-worktree hook
  try {
    const worktrees = await getWorktrees(ctx, Deno.cwd());
    const worktree = worktrees.find((wt) => wt.path === newPath);
    if (worktree) {
      await executeHookSafe(
        "post-move-worktree",
        worktree,
        repoInfo,
        newPath,
      );
    }
  } catch (error) {
    ctx.logger.warn(`Post-move-worktree hook failed: ${error}`);
  }

  ctx.logger.info(`Moved worktree from ${path} to ${newPath}`);
}

export async function removeWorktreeSafe(
  ctx: Ctx,
  branch: string | undefined,
  options: RemoveWorktreeOptions = {},
): Promise<void> {
  const { force = false, keepBranch = false } = options;

  let targetBranch = branch;
  if (!targetBranch) {
    const currentBranch = await getCurrentBranch(Deno.cwd());
    if (!currentBranch) {
      throw new Error("Not in a git repository or no current branch");
    }
    targetBranch = currentBranch;
  }

  const worktrees = await getWorktrees(ctx, Deno.cwd());
  const worktree = worktrees.find((wt) => wt.branch === targetBranch);

  if (!worktree) {
    throw new Error(`Worktree for branch ${targetBranch} not found`);
  }

  if (worktree.isMain) {
    throw new Error("Cannot remove main worktree");
  }

  const repoInfo = await detectRepo(ctx, Deno.cwd());

  // Execute pre-remove-worktree hook
  try {
    await executeHookSafe(
      "pre-remove-worktree",
      worktree,
      repoInfo,
      worktree.path,
    );
  } catch (error) {
    ctx.logger.warn(`Pre-remove-worktree hook failed: ${error}`);
  }

  const currentPath = await getCurrentWorktreePath(Deno.cwd());
  const shouldCloseTab = currentPath === worktree.path;

  ctx.logger.debug(`🗑️  Removing worktree:`);
  ctx.logger.debug(`   - Branch: ${targetBranch}`);
  ctx.logger.debug(`   - Path: ${worktree.path}`);
  ctx.logger.debug(`   - Force: ${force ? "Yes" : "No"}`);
  ctx.logger.debug(`   - Keep branch: ${keepBranch ? "Yes" : "No"}`);
  ctx.logger.debug(`   - Close tab: ${shouldCloseTab ? "Yes" : "No"}`);

  await removeWorktree(
    worktree.path,
    { force, keepBranch: true },
    repoInfo.mainPath,
  );

  if (!keepBranch) {
    ctx.logger.debug(`🗑️  Deleting branch: ${targetBranch}`);
    await deleteBranch(targetBranch, repoInfo.mainPath);
  } else {
    ctx.logger.debug(`✅ Keeping branch: ${targetBranch}`);
  }

  // Execute post-remove-worktree hook
  try {
    await executeHookSafe(
      "post-remove-worktree",
      worktree,
      repoInfo,
      repoInfo.mainPath,
    );
  } catch (error) {
    ctx.logger.warn(`Post-remove-worktree hook failed: ${error}`);
  }

  ctx.logger.info(`Removed worktree ${targetBranch}`);
}

export async function pruneWorktrees(ctx: Ctx): Promise<void> {
  const repoInfo = await detectRepo(ctx, Deno.cwd());

  // Execute pre-prune-worktree hook
  try {
    const currentPath = await getCurrentWorktreePath(Deno.cwd());
    const worktrees = await getWorktrees(ctx, Deno.cwd());
    const currentWorktree = worktrees.find((wt) => wt.path === currentPath);
    if (currentWorktree) {
      await executeHookSafe(
        "pre-prune-worktree",
        currentWorktree,
        repoInfo,
        currentPath,
      );
    }
  } catch (error) {
    ctx.logger.warn(`Pre-prune-worktree hook failed: ${error}`);
  }

  await executeGitWorktreeCommand(["prune"], Deno.cwd());

  // Execute post-prune-worktree hook
  try {
    const currentPath = await getCurrentWorktreePath(Deno.cwd());
    const worktrees = await getWorktrees(ctx, Deno.cwd());
    const currentWorktree = worktrees.find((wt) => wt.path === currentPath);
    if (currentWorktree) {
      await executeHookSafe(
        "post-prune-worktree",
        currentWorktree,
        repoInfo,
        currentPath,
      );
    }
  } catch (error) {
    ctx.logger.warn(`Post-prune-worktree hook failed: ${error}`);
  }

  ctx.logger.info("Pruned worktrees");
}

export async function unlockWorktree(
  ctx: Ctx,
  path: string,
): Promise<void> {
  const repoInfo = await detectRepo(ctx, Deno.cwd());

  // Execute pre-unlock-worktree hook
  try {
    const worktrees = await getWorktrees(ctx, Deno.cwd());
    const worktree = worktrees.find((wt) => wt.path === path);
    if (worktree) {
      await executeHookSafe(
        "pre-unlock-worktree",
        worktree,
        repoInfo,
        path,
      );
    }
  } catch (error) {
    ctx.logger.warn(`Pre-unlock-worktree hook failed: ${error}`);
  }

  await executeGitWorktreeCommand(["unlock", path], Deno.cwd());

  // Execute post-unlock-worktree hook
  try {
    const worktrees = await getWorktrees(ctx, Deno.cwd());
    const worktree = worktrees.find((wt) => wt.path === path);
    if (worktree) {
      await executeHookSafe(
        "post-unlock-worktree",
        worktree,
        repoInfo,
        path,
      );
    }
  } catch (error) {
    ctx.logger.warn(`Post-unlock-worktree hook failed: ${error}`);
  }

  ctx.logger.info(`Unlocked worktree at ${path}`);
}

export async function repairWorktree(
  ctx: Ctx,
  path: string,
): Promise<void> {
  const repoInfo = await detectRepo(ctx, Deno.cwd());

  // Execute pre-repair-worktree hook
  try {
    const worktrees = await getWorktrees(ctx, Deno.cwd());
    const worktree = worktrees.find((wt) => wt.path === path);
    if (worktree) {
      await executeHookSafe(
        "pre-repair-worktree",
        worktree,
        repoInfo,
        path,
      );
    }
  } catch (error) {
    ctx.logger.warn(`Pre-repair-worktree hook failed: ${error}`);
  }

  await executeGitWorktreeCommand(["repair", path], Deno.cwd());

  // Execute post-repair-worktree hook
  try {
    const worktrees = await getWorktrees(ctx, Deno.cwd());
    const worktree = worktrees.find((wt) => wt.path === path);
    if (worktree) {
      await executeHookSafe(
        "post-repair-worktree",
        worktree,
        repoInfo,
        path,
      );
    }
  } catch (error) {
    ctx.logger.warn(`Post-repair-worktree hook failed: ${error}`);
  }

  ctx.logger.info(`Repaired worktree at ${path}`);
}
