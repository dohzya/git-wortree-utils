// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { $ } from "dax";
import { basename, dirname, join, resolve } from "@std/path";
import type { Ctx } from "../ctx.ts";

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
  readonly isWorktreeOfBare: boolean;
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
    await $`git show-ref --verify --quiet refs/remotes/origin/${branch}`
      .cwd(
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

  const isBareResult = await $`git rev-parse --is-bare-repository`.quiet()
    .cwd(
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
    isWorktreeOfBare,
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
  await $`cd ${path} && git commit --allow-empty -m "Initial commit"`.cwd(
    cwd,
  );
}

export async function deleteBranch(branch: string, cwd: string): Promise<void> {
  try {
    await $`git branch -d ${branch}`.quiet().cwd(cwd);
  } catch {
    // Branch might not exist or be protected, ignore silently
  }
}

// Hooks management functions

export function getHooksDir(repoInfo: RepoInfo): string {
  if (repoInfo.isBare) {
    // For bare repos, hooks are in <root>/bare.git/hooks/
    return join(repoInfo.root, "bare.git", "hooks");
  } else if (repoInfo.isWorktreeOfBare) {
    // For worktrees of bare repos, hooks are in the bare repo
    return join(repoInfo.root, "bare.git", "hooks");
  } else {
    // For regular repos, hooks are in <main-path>/.git/hooks/
    return join(repoInfo.mainPath, ".git", "hooks");
  }
}

export async function hookExists(
  hookName: string,
  repoInfo: RepoInfo,
): Promise<boolean> {
  const hooksDir = await getHooksDir(repoInfo);
  const hookPath = join(hooksDir, hookName);

  try {
    const stat = await Deno.stat(hookPath);
    return stat.isFile;
  } catch {
    return false;
  }
}

export async function hookIsExecutable(
  hookName: string,
  repoInfo: RepoInfo,
): Promise<boolean> {
  const hooksDir = await getHooksDir(repoInfo);
  const hookPath = join(hooksDir, hookName);

  try {
    const stat = await Deno.stat(hookPath);
    if (!stat.isFile) return false;

    // Check if file is executable
    const mode = stat.mode;
    return mode !== null && (mode & 0o111) !== 0;
  } catch {
    return false;
  }
}

export async function listHooks(repoInfo: RepoInfo): Promise<string[]> {
  const hooksDir = await getHooksDir(repoInfo);

  try {
    const entries = [];
    for await (const entry of Deno.readDir(hooksDir)) {
      if (
        entry.isFile && !entry.name.endsWith(".sample") &&
        !entry.name.endsWith(".disabled")
      ) {
        entries.push(entry.name);
      }
    }
    return entries.sort();
  } catch {
    return [];
  }
}

export async function listHookSamples(repoInfo: RepoInfo): Promise<string[]> {
  const hooksDir = await getHooksDir(repoInfo);

  try {
    const entries = [];
    for await (const entry of Deno.readDir(hooksDir)) {
      if (entry.isFile && entry.name.endsWith(".sample")) {
        entries.push(entry.name.replace(".sample", ""));
      }
    }
    return entries.sort();
  } catch {
    return [];
  }
}

export async function enableHookFromSample(
  hookName: string,
  repoInfo: RepoInfo,
): Promise<void> {
  const hooksDir = await getHooksDir(repoInfo);
  const samplePath = join(hooksDir, `${hookName}.sample`);
  const hookPath = join(hooksDir, hookName);

  // Copy sample to hook
  await Deno.copyFile(samplePath, hookPath);

  // Make executable
  await Deno.chmod(hookPath, 0o755);
}

export async function disableHook(
  hookName: string,
  repoInfo: RepoInfo,
): Promise<void> {
  const hooksDir = await getHooksDir(repoInfo);
  const hookPath = join(hooksDir, hookName);
  const disabledPath = join(hooksDir, `${hookName}.disabled`);

  // Rename hook to disabled
  await Deno.rename(hookPath, disabledPath);

  // Remove execute permissions
  await Deno.chmod(disabledPath, 0o644);
}

export async function deleteHook(
  hookName: string,
  repoInfo: RepoInfo,
): Promise<void> {
  const hooksDir = await getHooksDir(repoInfo);
  const hookPath = join(hooksDir, hookName);
  const disabledPath = join(hooksDir, `${hookName}.disabled`);

  // Remove both hook and disabled versions
  try {
    await Deno.remove(hookPath);
  } catch {
    // Ignore if doesn't exist
  }

  try {
    await Deno.remove(disabledPath);
  } catch {
    // Ignore if doesn't exist
  }
}

export async function executeHookScript(
  hookName: string,
  cwd: string,
  env: Record<string, string>,
  repoInfo: RepoInfo,
): Promise<void> {
  const hooksDir = await getHooksDir(repoInfo);
  const hookPath = join(hooksDir, hookName);

  // Check if hook exists and is executable
  if (
    !(await hookExists(hookName, repoInfo)) ||
    !(await hookIsExecutable(hookName, repoInfo))
  ) {
    return; // Silent no-op
  }

  // Execute the hook script
  const command = new Deno.Command(hookPath, {
    cwd,
    env: { ...Deno.env.toObject(), ...env },
    stdout: "inherit",
    stderr: "inherit",
  });

  const result = await command.output();

  if (result.code !== 0) {
    throw new Error(
      `Hook ${hookName} failed with exit code ${result.code}`,
    );
  }
}

export async function readHookContent(
  hookName: string,
  repoInfo: RepoInfo,
): Promise<string> {
  const hooksDir = await getHooksDir(repoInfo);
  const hookPath = join(hooksDir, hookName);
  const disabledPath = join(hooksDir, `${hookName}.disabled`);

  // Try to read enabled hook first, then disabled
  try {
    return await Deno.readTextFile(hookPath);
  } catch {
    try {
      return await Deno.readTextFile(disabledPath);
    } catch {
      throw new Error(`Hook ${hookName} not found`);
    }
  }
}

export async function writeHookContent(
  hookName: string,
  content: string,
  repoInfo: RepoInfo,
): Promise<void> {
  const hooksDir = await getHooksDir(repoInfo);
  const hookPath = join(hooksDir, hookName);
  const disabledPath = join(hooksDir, `${hookName}.disabled`);

  // Determine which file to write to based on what exists
  const hookFileExists = await hookExists(hookName, repoInfo);
  const disabledExists = await Deno.stat(disabledPath).then(() => true).catch(
    () => false,
  );

  let targetPath: string;
  if (hookFileExists) {
    targetPath = hookPath;
  } else if (disabledExists) {
    targetPath = disabledPath;
  } else {
    targetPath = hookPath; // Default to enabled hook
  }

  await Deno.writeTextFile(targetPath, content);

  // Make executable if it's the enabled hook
  if (targetPath === hookPath) {
    await Deno.chmod(hookPath, 0o755);
  }
}

// Generic git worktree command execution
export async function executeGitWorktreeCommand(
  args: string[],
  cwd: string,
): Promise<void> {
  await $`git worktree ${args}`.cwd(cwd);
}
