// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { resolve } from "@std/path";
import type { RepoInfo, WorktreeInfo } from "./git.ts";

interface BuildEnvVarsOptions {
  readonly worktreeInfo: WorktreeInfo;
  readonly repoInfo: RepoInfo;
}

export { printRaw } from "./system.ts";

export function buildEnvVars(
  options: BuildEnvVarsOptions,
): Record<string, string> {
  const { worktreeInfo, repoInfo } = options;

  const env: Record<string, string> = {
    GIT_WT_ROOT: resolve(repoInfo.root),
    GIT_WT_MAIN_PATH: resolve(repoInfo.mainPath),
    GIT_WT_WORKTREE_PATH: resolve(worktreeInfo.path),
    GIT_WT_BRANCH: worktreeInfo.branch,
    GIT_WT_IS_MAIN: worktreeInfo.isMain ? "true" : "false",
    GIT_WT_IS_BARE: repoInfo.isBare ? "true" : "false",
    GIT_WT_MAIN_BRANCH: repoInfo.mainBranch,
  };

  return env;
}

// Build minimal env vars for hooks (only the 3 essential variables)
export function buildHookEnvVars(
  options: BuildEnvVarsOptions,
): Record<string, string> {
  const { worktreeInfo, repoInfo } = options;

  return {
    GIT_WT_ROOT: resolve(repoInfo.root),
    GIT_WT_MAIN_PATH: resolve(repoInfo.mainPath),
    GIT_WT_WORKTREE_PATH: resolve(worktreeInfo.path),
  };
}
