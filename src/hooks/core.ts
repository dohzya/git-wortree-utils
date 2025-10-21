// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { join } from "@std/path";
import type { RepoInfo } from "../common/git.ts";
import {
  deleteHook,
  disableHook,
  enableHookFromSample,
  executeHookScript,
  getHooksDir,
  hookIsExecutable,
  listHooks,
  listHookSamples,
} from "../common/git.ts";
import { buildHookEnvVars } from "../common/core.ts";
import type { WorktreeInfo } from "../common/git.ts";

export interface HookStatus {
  name: string;
  enabled: boolean;
  disabled: boolean;
  conflicted: boolean;
  hasSample: boolean;
}

export async function getHookStatus(
  hookName: string,
  repoInfo: RepoInfo,
): Promise<HookStatus> {
  const hooksDir = await getHooksDir(repoInfo);
  const hookPath = join(hooksDir, hookName);
  const disabledPath = join(hooksDir, `${hookName}.disabled`);
  const samplePath = join(hooksDir, `${hookName}.sample`);

  const hookExists = await Deno.stat(hookPath).then(() => true).catch(() =>
    false
  );
  const disabledExists = await Deno.stat(disabledPath).then(() => true).catch(
    () => false,
  );
  const sampleExists = await Deno.stat(samplePath).then(() => true).catch(
    () => false,
  );

  const hookExecutable = hookExists &&
    await hookIsExecutable(hookName, repoInfo);
  const conflicted = hookExists && disabledExists;

  return {
    name: hookName,
    enabled: hookExecutable && !disabledExists,
    disabled: disabledExists || (hookExists && !hookExecutable),
    conflicted,
    hasSample: sampleExists,
  };
}

export async function getAllHookStatuses(
  repoInfo: RepoInfo,
): Promise<HookStatus[]> {
  const hooks = await listHooks(repoInfo);
  const samples = await listHookSamples(repoInfo);

  // Get all unique hook names
  const allNames = new Set([...hooks, ...samples]);

  const statuses: HookStatus[] = [];
  for (const name of allNames) {
    statuses.push(await getHookStatus(name, repoInfo));
  }

  return statuses.sort((a, b) => a.name.localeCompare(b.name));
}

export async function enableHook(
  hookName: string,
  repoInfo: RepoInfo,
  force = false,
): Promise<void> {
  const status = await getHookStatus(hookName, repoInfo);

  if (status.enabled) {
    return; // Already enabled
  }

  if (status.conflicted && !force) {
    throw new Error(
      `Hook ${hookName} is conflicted (both enabled and disabled versions exist). Use --force to resolve.`,
    );
  }

  if (status.conflicted && force) {
    // Make the enabled version executable
    const hooksDir = await getHooksDir(repoInfo);
    const hookPath = join(hooksDir, hookName);
    await Deno.chmod(hookPath, 0o755);
    return;
  }

  if (status.disabled) {
    // Copy from disabled version
    const hooksDir = await getHooksDir(repoInfo);
    const disabledPath = join(hooksDir, `${hookName}.disabled`);
    const hookPath = join(hooksDir, hookName);

    await Deno.copyFile(disabledPath, hookPath);
    await Deno.chmod(hookPath, 0o755);
    return;
  }

  if (status.hasSample) {
    // Copy from sample
    await enableHookFromSample(hookName, repoInfo);
    return;
  }

  throw new Error(`Hook ${hookName} not found`);
}

export async function disableHookSafe(
  hookName: string,
  repoInfo: RepoInfo,
): Promise<void> {
  const status = await getHookStatus(hookName, repoInfo);

  if (status.disabled) {
    return; // Already disabled
  }

  if (status.conflicted) {
    throw new Error(
      `Hook ${hookName} is conflicted (both enabled and disabled versions exist). Use --force to resolve.`,
    );
  }

  if (!status.enabled) {
    throw new Error(`Hook ${hookName} is not enabled`);
  }

  await disableHook(hookName, repoInfo);
}

export async function deleteHookSafe(
  hookName: string,
  repoInfo: RepoInfo,
  force = false,
): Promise<void> {
  const status = await getHookStatus(hookName, repoInfo);

  if (status.enabled && !force) {
    throw new Error(
      `Hook ${hookName} is enabled. Use --force to delete it.`,
    );
  }

  if (status.conflicted && !force) {
    throw new Error(
      `Hook ${hookName} is conflicted (both enabled and disabled versions exist). Use --force to delete both.`,
    );
  }

  await deleteHook(hookName, repoInfo);
}

export async function executeHookSafe(
  hookName: string,
  worktreeInfo: WorktreeInfo,
  repoInfo: RepoInfo,
  cwd: string,
  force = false,
): Promise<void> {
  const status = await getHookStatus(hookName, repoInfo);

  if (!status.enabled && !force) {
    // Silently skip disabled hooks for automatic execution
    return;
  }

  const env = buildHookEnvVars({
    worktreeInfo,
    repoInfo,
  });

  await executeHookScript(hookName, cwd, env, repoInfo);
}

export async function executeHookManual(
  hookName: string,
  worktreeInfo: WorktreeInfo,
  repoInfo: RepoInfo,
  cwd: string,
  force = false,
): Promise<void> {
  const status = await getHookStatus(hookName, repoInfo);

  if (!status.enabled && !force) {
    throw new Error(
      `Hook ${hookName} is not enabled. Use --force to execute it anyway.`,
    );
  }

  const env = buildHookEnvVars({
    worktreeInfo,
    repoInfo,
  });

  await executeHookScript(hookName, cwd, env, repoInfo);
}
