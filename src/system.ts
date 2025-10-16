// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { $ } from "dax";
import { basename, dirname, join, resolve } from "@std/path";
import { copy } from "@std/fs";
import type { RepoInfo, WorktreeInfo } from "./git.ts";
import type { Ctx } from "./ctx.ts";

interface CopyFilesOptions {
  readonly patterns: string[];
  readonly exclude?: string[];
}

interface BuildEnvVarsOptions {
  readonly worktreeInfo: WorktreeInfo;
  readonly repoInfo: RepoInfo;
  readonly projectName?: string;
}

export async function getCurrentWorktreePath(): Promise<string> {
  const result = await $`pwd`.quiet();
  return result.stdout.trim();
}

export function matchPattern(file: string, patterns: string[]): boolean {
  for (const pattern of patterns) {
    if (pattern.startsWith("!")) {
      const excludePattern = pattern.substring(1);
      if (matchSinglePattern(file, excludePattern)) {
        return false;
      }
    } else {
      if (matchSinglePattern(file, pattern)) {
        return true;
      }
    }
  }
  return false;
}

function matchSinglePattern(file: string, pattern: string): boolean {
  try {
    let regexPattern = pattern
      .replace(/\./g, "\\.")
      .replace(/\*/g, ".*")
      .replace(/\?/g, ".");

    regexPattern = regexPattern.replace(/\*\*/g, ".*");

    if (pattern.startsWith("/")) {
      regexPattern = "^" + regexPattern.substring(1);
    } else {
      regexPattern = ".*" + regexPattern;
    }

    const regex = new RegExp(regexPattern);
    return regex.test(file);
  } catch {
    return false;
  }
}

export async function copyFiles(
  from: string,
  to: string,
  options: CopyFilesOptions,
): Promise<void> {
  const { patterns, exclude = [] } = options;

  const allFiles: string[] = [];

  async function collectFiles(dir: string, basePath = ""): Promise<void> {
    try {
      for await (const entry of Deno.readDir(dir)) {
        const fullPath = join(dir, entry.name);
        const relativePath = join(basePath, entry.name);

        if (entry.isDirectory) {
          await collectFiles(fullPath, relativePath);
        } else {
          allFiles.push(relativePath);
        }
      }
    } catch {
      // Directory might not exist, ignore
    }
  }

  await collectFiles(from);

  const filesToCopy = allFiles.filter((file) => {
    const matchesInclude = patterns.some((pattern) =>
      !pattern.startsWith("!") && matchPattern(file, [pattern])
    );

    const matchesExclude = exclude.some((pattern) =>
      matchPattern(file, [pattern])
    );

    return matchesInclude && !matchesExclude;
  });
  for (const file of filesToCopy) {
    const sourcePath = join(from, file);
    const destPath = join(to, file);

    const destDir = dirname(destPath);
    await Deno.mkdir(destDir, { recursive: true });

    await copy(sourcePath, destPath, { overwrite: true });
  }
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

export async function executeWithEnv(
  ctx: Ctx,
  command: string,
  options: { env: Record<string, string>; cwd?: string },
): Promise<void> {
  const { env, cwd } = options;

  // Use dax to execute the command through shell
  // This handles complex commands with quotes, pipes, etc. properly
  let daxCommand = $.raw`${command}`
    .env({ ...Deno.env.toObject(), ...env })
    .printCommand(false) // Don't print the command, just execute it
    .stdout("inherit") // Allow stdout to be inherited
    .stderr("inherit"); // Allow stderr to be inherited

  // Only set cwd if it's provided
  if (cwd) {
    daxCommand = daxCommand.cwd(cwd);
  }

  // Debug logging
  ctx.logger.debug(`Executing command: ${command}`);
  ctx.logger.debug(`Working directory: ${cwd || "current"}`);
  ctx.logger.debug(`Environment variables: ${JSON.stringify(env, null, 2)}`);

  const result = await daxCommand;

  // Check exit code instead of success property
  if (result.code !== 0) {
    throw new Error(`Command failed with exit code ${result.code}`);
  }
}

export function getProjectName(repoInfo: RepoInfo): string {
  return basename(repoInfo.root);
}
