// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { basename, resolve } from "@std/path";
import type { RepoInfo, WorktreeInfo } from "./git.ts";

interface BuildEnvVarsOptions {
  readonly worktreeInfo: WorktreeInfo;
  readonly repoInfo: RepoInfo;
  readonly projectName?: string;
}

// Use this instead of console.log when output must be printed as-is
// (e.g., for shell parsing, JSON output, or user-facing help text)
export function printRaw(message: string): void {
  console.log(message);
}

export function buildEnvVars(
  options: BuildEnvVarsOptions,
): Record<string, string> {
  const { worktreeInfo, repoInfo, projectName } = options;

  const env: Record<string, string> = {
    GIT_WT_ROOT: resolve(repoInfo.root),
    GIT_WT_MAIN_PATH: resolve(repoInfo.mainPath),
    GIT_WT_WORKTREE_PATH: resolve(worktreeInfo.path),
    GIT_WT_BRANCH: worktreeInfo.branch,
    GIT_WT_IS_MAIN: worktreeInfo.isMain ? "true" : "false",
    GIT_WT_IS_BARE: repoInfo.isBare ? "true" : "false",
    GIT_WT_MAIN_BRANCH: repoInfo.mainBranch,
  };

  if (projectName) {
    env.GIT_WT_PROJECT_NAME = projectName;
  }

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

export function getProjectName(repoInfo: RepoInfo): string {
  return basename(repoInfo.root);
}
