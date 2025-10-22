// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { join } from "@std/path";
import type { RepoInfo } from "../common/git.ts";
import {
  deleteHook,
  disableHook,
  enableHookFromSample,
  executeHookScript,
  getConfig,
  getHooksDir,
  hookIsExecutable,
  listHooks,
  listHookSamples,
  readHookContent,
  writeHookContent,
} from "../common/git.ts";
import { buildHookEnvVars } from "../common/core.ts";
import type { WorktreeInfo } from "../common/git.ts";
import type { Ctx } from "../common/ctx.ts";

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

export async function showHook(
  hookName: string,
  repoInfo: RepoInfo,
): Promise<string> {
  return await readHookContent(hookName, repoInfo);
}

export async function editHook(
  _ctx: Ctx,
  hookName: string,
  repoInfo: RepoInfo,
  editor?: string,
): Promise<void> {
  // Get editor from parameter, config, or environment
  let editorCmd = editor;
  if (!editorCmd) {
    editorCmd = await getConfig("hooks.editor", {}, Deno.cwd());
  }
  if (!editorCmd) {
    editorCmd = await getConfig("core.editor", {}, Deno.cwd());
  }
  if (!editorCmd) {
    editorCmd = Deno.env.get("EDITOR");
  }
  if (!editorCmd) {
    throw new Error(
      "No editor configured. Set hooks.editor, core.editor, or $EDITOR",
    );
  }

  // Read current content
  const currentContent = await readHookContent(hookName, repoInfo);

  // Create temporary file
  const tempFile = await Deno.makeTempFile({ suffix: `.${hookName}` });
  try {
    // Write current content to temp file
    await Deno.writeTextFile(tempFile, currentContent);

    // Launch editor - handle commands with arguments like "code --wait"
    const commandParts = editorCmd.split(/\s+/);
    const program = commandParts[0];
    const args = commandParts.slice(1).concat([tempFile]);

    const command = new Deno.Command(program, {
      args,
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    });

    const result = await command.output();
    if (result.code !== 0) {
      throw new Error(`Editor exited with code ${result.code}`);
    }

    // Read modified content
    const modifiedContent = await Deno.readTextFile(tempFile);

    // Write back to hook
    await writeHookContent(hookName, modifiedContent, repoInfo);
  } finally {
    // Clean up temp file
    try {
      await Deno.remove(tempFile);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export async function createHook(
  hookName: string,
  repoInfo: RepoInfo,
  force = false,
): Promise<void> {
  const hooksDir = await getHooksDir(repoInfo);
  const hookPath = join(hooksDir, hookName);
  const disabledPath = join(hooksDir, `${hookName}.disabled`);

  // Check if hook already exists
  const hookExists = await Deno.stat(hookPath).then(() => true).catch(() =>
    false
  );
  const disabledExists = await Deno.stat(disabledPath).then(() => true).catch(
    () => false,
  );

  if ((hookExists || disabledExists) && !force) {
    throw new Error(
      `Hook ${hookName} already exists. Use --force to overwrite.`,
    );
  }

  // Create hook with shebang
  const content = "#!/bin/sh\n\n";
  await Deno.writeTextFile(hookPath, content);
  await Deno.chmod(hookPath, 0o755);
}
