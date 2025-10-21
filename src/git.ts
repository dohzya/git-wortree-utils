// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { $ } from "dax";
import { basename, dirname, join, resolve } from "@std/path";
import type { Ctx } from "./ctx.ts";

export interface WorktreeInfo {
  path: string;
  branch: string;
  isMain: boolean;
}

export interface RepoInfo {
  readonly root: string;
  readonly mainPath: string;
  readonly isBare: boolean;
  readonly mainBranch: string;
}

interface GetConfigOptions {
  readonly defaultValue?: string;
}

interface CreateWorktreeOptions {
  readonly from?: string;
  readonly path?: string;
  readonly force?: boolean;
}

interface RemoveWorktreeOptions {
  readonly force?: boolean;
  readonly keepBranch?: boolean;
}

export async function getConfig(
  key: string,
  options: GetConfigOptions = {},
  cwd: string,
): Promise<string | undefined> {
  try {
    const result = await $`git config --get ${key}`.quiet().cwd(cwd);
    return result.stdout.trim() || options.defaultValue;
  } catch {
    return options.defaultValue;
  }
}

export async function setConfig(
  key: string,
  value: string,
  cwd: string,
): Promise<void> {
  await $`git config ${key} ${value}`.cwd(cwd);
}

export async function unsetConfig(key: string, cwd: string): Promise<void> {
  await $`git config --unset ${key}`.quiet().cwd(cwd);
}

export async function getConfigAll(
  key: string,
  cwd: string,
): Promise<string[]> {
  try {
    const result = await $`git config --get-all ${key}`.quiet().cwd(cwd);
    return result.stdout.trim().split("\n").filter((line) => line.length > 0);
  } catch {
    return [];
  }
}

export async function setConfigAppend(
  key: string,
  value: string,
  cwd: string,
): Promise<void> {
  await $`git config --add ${key} ${value}`.cwd(cwd);
}

export async function unsetConfigAll(key: string, cwd: string): Promise<void> {
  await $`git config --unset-all ${key}`.quiet().cwd(cwd);
}

export async function getWorktrees(
  ctx: Ctx,
  cwd: string,
): Promise<WorktreeInfo[]> {
  const result = await $`git worktree list --porcelain`.quiet().cwd(cwd);
  const lines = result.stdout.trim().split("\n");
  ctx.logger.debug(`Git worktree list output: ${result.stdout}`);

  const worktrees: WorktreeInfo[] = [];
  let currentWorktree: Partial<WorktreeInfo> = {};
  let isBareWorktree = false;

  for (const line of lines) {
    if (line.startsWith("worktree ")) {
      if (currentWorktree.path && !isBareWorktree) {
        worktrees.push(currentWorktree as WorktreeInfo);
      }
      currentWorktree = { path: line.substring(9) };
      isBareWorktree = false;
    } else if (line === "bare") {
      isBareWorktree = true;
    } else if (line.startsWith("branch ")) {
      const branchRef = line.substring(7);
      const branchName = branchRef.replace("refs/heads/", "");
      currentWorktree.branch = branchName;
    }
  }

  if (currentWorktree.path && !isBareWorktree) {
    worktrees.push(currentWorktree as WorktreeInfo);
  }

  const repoInfo = await detectRepo(ctx, cwd);
  for (const worktree of worktrees) {
    worktree.isMain = worktree.path === repoInfo.mainPath;
  }

  ctx.logger.debug(`Parsed worktrees: ${JSON.stringify(worktrees, null, 2)}`);

  return worktrees;
}

export async function createWorktree(
  ctx: Ctx,
  branch: string,
  options: CreateWorktreeOptions = {},
  cwd: string,
): Promise<string> {
  const args = ["worktree", "add"];

  if (options.force) {
    args.push("--force");
  }

  if (options.path) {
    args.push(options.path);
  }

  if (options.from) {
    args.push("-b", branch, options.from);
  } else {
    args.push(branch);
  }

  ctx.logger.debug(`Executing: git ${args.join(" ")}`);

  try {
    const result = await $`git ${args}`.stdout("piped").cwd(cwd);
    ctx.logger.debug(`Git output: ${result.stdout.trim()}`);
    return result.stdout.trim();
  } catch (error) {
    ctx.logger.error(`Git command failed: ${error}`);
    ctx.logger.error(`Command: git ${args.join(" ")}`);
    // Try to get stderr from the error if available
    if (error instanceof Error && "stderr" in error) {
      ctx.logger.error(`Git stderr: ${(error as { stderr: string }).stderr}`);
    }
    throw error;
  }
}

export async function removeWorktree(
  path: string,
  options: RemoveWorktreeOptions = {},
  cwd: string,
): Promise<void> {
  const args = ["worktree", "remove"];

  if (options.force) {
    args.push("--force");
  }

  args.push(path);

  await $`git ${args}`.cwd(cwd);

  if (!options.keepBranch) {
    try {
      const branchName = basename(path);
      await $`git branch -D ${branchName}`.quiet().cwd(cwd);
    } catch {
      // Branch might not exist or be protected, ignore silently
    }
  }
}

export async function getCurrentBranch(
  cwd: string,
): Promise<string | undefined> {
  try {
    const result = await $`git branch --show-current`.quiet().cwd(cwd);
    return result.stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

export async function getBranchUpstream(
  branch: string,
  cwd: string,
): Promise<string | undefined> {
  try {
    const result = await $`git rev-parse --abbrev-ref ${branch}@{upstream}`
      .quiet().cwd(cwd);
    return result.stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

export async function branchExists(
  branch: string,
  cwd: string,
): Promise<boolean> {
  try {
    await $`git show-ref --verify --quiet refs/heads/${branch}`.cwd(cwd);
    return true;
  } catch {
    return false;
  }
}

export async function remoteBranchExists(
  branch: string,
  cwd: string,
): Promise<boolean> {
  try {
    await $`git show-ref --verify --quiet refs/remotes/origin/${branch}`.cwd(
      cwd,
    );
    return true;
  } catch {
    return false;
  }
}

export async function detectRepo(ctx: Ctx, cwd: string): Promise<RepoInfo> {
  const gitDirResult = await $`git rev-parse --git-dir`.quiet().cwd(cwd);
  const gitDir = gitDirResult.stdout.trim();
  ctx.logger.debug(`Git dir: ${gitDir}`);

  const workTreeResult = await $`git rev-parse --show-toplevel`.quiet().cwd(
    cwd,
  );
  const workTreeRoot = workTreeResult.stdout.trim();
  ctx.logger.debug(`Work tree root: ${workTreeRoot}`);

  const isBareResult = await $`git rev-parse --is-bare-repository`.quiet().cwd(
    cwd,
  );
  const isBare = isBareResult.stdout.trim() === "true";
  ctx.logger.debug(`Is bare: ${isBare}`);

  let root: string;
  let mainPath: string;

  const mainBranch =
    await getConfig("init.defaultBranch", { defaultValue: "main" }, cwd) ||
    "main";

  const isWorktreeOfBare = gitDir.includes("/worktrees/");
  ctx.logger.debug(`Is worktree of bare: ${isWorktreeOfBare}`);

  if (isBare) {
    root = dirname(gitDir);
    mainPath = join(root, mainBranch);

    const currentPath = await getCurrentWorktreePath(cwd);
    if (currentPath === gitDir || currentPath.endsWith("/bare.git")) {
      throw new Error(
        `Cannot run worktree commands from bare.git directory. ` +
          `Please run from a worktree (e.g., cd ../${mainBranch})`,
      );
    }
  } else if (isWorktreeOfBare) {
    const bareRepoPath = gitDir.replace(/\/worktrees\/[^/]+$/, "");
    root = dirname(bareRepoPath);
    mainPath = join(root, mainBranch);
  } else {
    root = dirname(workTreeRoot);
    mainPath = workTreeRoot;
  }

  ctx.logger.debug(`Root: ${root}, Main path: ${mainPath}`);

  return {
    root,
    mainPath,
    isBare,
    mainBranch,
  };
}

export async function getCurrentWorktreePath(cwd: string): Promise<string> {
  const result = await $`pwd`.quiet().cwd(cwd);
  return resolve(result.stdout.trim());
}

export async function isGitRepo(cwd: string): Promise<boolean> {
  try {
    await $`git rev-parse --git-dir`.quiet().cwd(cwd);
    return true;
  } catch {
    return false;
  }
}

export async function initRepo(
  path: string,
  bare = false,
  cwd: string,
): Promise<void> {
  const args = ["init"];
  if (bare) {
    args.push("--bare");
  }
  args.push(path);

  await $`git ${args}`.cwd(cwd);
}

export async function cloneRepo(
  url: string,
  cwd: string,
  path?: string,
  bare = false,
): Promise<void> {
  const args = ["clone"];
  if (bare) {
    args.push("--bare");
  }
  args.push(url);
  if (path) {
    args.push(path);
  }

  await $`git ${args}`.cwd(cwd);
}

export async function setConfigWithGitDir(
  gitDir: string,
  key: string,
  value: string,
  cwd: string,
): Promise<void> {
  await $`git --git-dir=${gitDir} config ${key} ${value}`.cwd(cwd);
}

export async function createInitialCommit(
  path: string,
  cwd: string,
): Promise<void> {
  await $`cd ${path} && git commit --allow-empty -m "Initial commit"`.cwd(cwd);
}

export async function deleteBranch(branch: string, cwd: string): Promise<void> {
  try {
    await $`git branch -d ${branch}`.quiet().cwd(cwd);
  } catch {
    // Branch might not exist or be protected, ignore silently
  }
}
