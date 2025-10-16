// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { join, relative } from "@std/path";
import {
  branchExists,
  cloneRepo,
  createInitialCommit,
  createWorktree,
  detectRepo,
  getConfig,
  getCurrentBranch,
  getCurrentWorktreePath,
  getWorktrees,
  initRepo,
  isGitRepo,
  remoteBranchExists,
  removeWorktree,
  type RepoInfo,
  setConfig,
  setConfigWithGitDir,
  unsetConfig,
  type WorktreeInfo,
} from "./git.ts";
import {
  closeCurrentTab,
  createTab,
  isWezterm,
  isWeztermAvailable,
} from "./wezterm.ts";
import {
  buildEnvVars,
  copyFiles,
  executeWithEnv,
  getProjectName,
} from "./system.ts";
import type { Ctx, WithConfig, WithRepoInfo } from "./ctx.ts";

export interface Config {
  readonly projectName: string;
  readonly filesToCopy: string[];
  readonly hooks: {
    readonly "before-create"?: string;
    readonly "after-create"?: string;
    readonly "before-open"?: string;
    readonly "after-open"?: string;
    readonly "before-remove"?: string;
  };
  readonly weztermEnabled: boolean;
  readonly mainBranch: string;
}

interface CloneOptions {
  readonly bare?: boolean;
  readonly path?: string;
}

interface InitOptions {
  readonly bare?: boolean;
  readonly path?: string;
  readonly project?: string;
}

export interface ConvertOptions {
  readonly bare?: boolean;
  readonly configOnly?: boolean;
  readonly project?: string;
  readonly dryRun?: boolean;
}

export interface CreateOptions {
  readonly from?: string;
  readonly path?: string;
  readonly force?: boolean;
  readonly noWezterm?: boolean;
  readonly dryRun?: boolean;
}

interface ListOptions {
  readonly json?: boolean;
}

interface OpenOptions {
  readonly create?: boolean;
  readonly noWezterm?: boolean;
}

export interface RemoveOptions {
  readonly force?: boolean;
  readonly keepBranch?: boolean;
  readonly dryRun?: boolean;
}

interface RunOptions {
  readonly worktree?: string;
}

interface ListHooksOptions {
  readonly configured?: boolean;
  readonly json?: boolean;
}

interface CreateHookOptions {
  readonly force?: boolean;
}

interface UpdateHookOptions {
  readonly force?: boolean;
}

const VALID_HOOKS = [
  "before-create",
  "after-create",
  "before-open",
  "after-open",
  "before-remove",
] as const;

type HookName = typeof VALID_HOOKS[number];

export async function loadConfig(repoInfo: RepoInfo): Promise<Config> {
  const projectName = await getConfig("worktree-utils.project.name") ||
    getProjectName(repoInfo);
  const filesToCopyStr = await getConfig("worktree-utils.files-to-copy") || "";
  const filesToCopy = filesToCopyStr
    ? filesToCopyStr.split(",").map((s) => s.trim())
    : [];

  const hooks = {
    "before-create": await getConfig("worktree-utils.hook.before-create"),
    "after-create": await getConfig("worktree-utils.hook.after-create"),
    "before-open": await getConfig("worktree-utils.hook.before-open"),
    "after-open": await getConfig("worktree-utils.hook.after-open"),
    "before-remove": await getConfig("worktree-utils.hook.before-remove"),
  };

  const weztermEnabled = (await getConfig("worktree-utils.wezterm.enabled", {
    defaultValue: "true",
  })) === "true";
  const mainBranch =
    await getConfig("init.defaultBranch", { defaultValue: "main" }) || "main";

  return {
    projectName,
    filesToCopy,
    hooks,
    weztermEnabled,
    mainBranch,
  };
}

interface ExecuteHookInternalOptions {
  readonly env: Record<string, string>;
  readonly cwd?: string;
}

async function executeHook(
  ctx: Ctx,
  hookName: keyof Config["hooks"],
  hook: string,
  options: ExecuteHookInternalOptions,
): Promise<void> {
  if (!hook) return;

  console.log(`Executing ${hookName} hook...`);
  await executeWithEnv(ctx, hook, options);
}

async function calculateWorktreePath(
  branch: string,
  repoInfo: RepoInfo,
): Promise<string> {
  const currentPath = await getCurrentWorktreePath();
  const relativePath = relative(currentPath, repoInfo.root);
  return join(relativePath || "../", branch);
}

export async function clone(
  ctx: Ctx,
  url: string,
  options: CloneOptions = {},
): Promise<void> {
  const { bare = false, path } = options;

  await cloneRepo(url, path, bare);

  if (path) {
    Deno.chdir(path);
  }
  const repoInfo = await detectRepo(ctx);
  await setupConfig(ctx, repoInfo, bare);
}

export async function init(ctx: Ctx, options: InitOptions = {}): Promise<void> {
  const { bare = false, path, project } = options;

  ctx.logger.debug(
    `Initializing repository, bare: ${bare}, path: ${path}, project: ${project}`,
  );

  if (bare) {
    const repoName = path || ".";
    const barePath = join(repoName, "bare.git");
    const mainPath = join(repoName, "main");

    ctx.logger.debug(`Creating bare repo at: ${barePath}`);
    await initRepo(barePath, true);

    await setConfigWithGitDir(barePath, "user.name", "Git Worktree Utils");
    await setConfigWithGitDir(
      barePath,
      "user.email",
      "git-worktree-utils@localhost",
    );

    ctx.logger.debug(`Creating main worktree at: ${mainPath}`);
    await createWorktree(ctx, "main", { path: mainPath });

    ctx.logger.debug(`Creating initial commit in worktree`);
    await createInitialCommit(mainPath);

    Deno.chdir(mainPath);
  } else {
    const repoName = path || ".";
    const mainPath = join(repoName, "main");

    ctx.logger.debug(`Creating classic repo at: ${mainPath}`);
    await initRepo(mainPath, false);

    Deno.chdir(mainPath);
  }

  const repoInfo = await detectRepo(ctx);
  await setupConfig(ctx, repoInfo, bare, project);
}

export async function convert(
  ctx: Ctx & WithRepoInfo,
  options: ConvertOptions = {},
): Promise<void> {
  if (!(await isGitRepo())) {
    throw new Error("Not in a git repository");
  }

  const { bare = false, configOnly = false, project, dryRun = false } = options;

  if (dryRun) {
    console.log("🔍 DRY RUN - What would be done:");
    console.log("");

    if (configOnly) {
      console.log("📝 Would add git-worktree-utils configuration:");
      console.log(
        `   - worktree-utils.project.name: "${
          project || getProjectName(ctx.repoInfo)
        }"`,
      );
      console.log(`   - worktree-utils.wezterm.enabled: "true"`);
      console.log("");
      console.log("✅ No repository structure changes would be made");
    } else if (bare) {
      console.log("❌ Bare conversion is not yet implemented");
    } else {
      console.log("📝 Would add git-worktree-utils configuration:");
      console.log(
        `   - worktree-utils.project.name: "${
          project || getProjectName(ctx.repoInfo)
        }"`,
      );
      console.log(`   - worktree-utils.wezterm.enabled: "true"`);
      console.log("");
      console.log("✅ No repository structure changes would be made");
    }

    console.log("");
    console.log("💡 Run without --dry-run to apply these changes");
    return;
  }

  if (configOnly) {
    // Only add git-worktree-utils configuration without changing repository structure
    await setupConfig(ctx, ctx.repoInfo, bare, project);
    console.log(
      "Added git-worktree-utils configuration to existing repository",
    );
    return;
  }

  if (bare) {
    throw new Error("Bare conversion not yet implemented");
  }

  await setupConfig(ctx, ctx.repoInfo, bare, project);
}

async function setupConfig(
  ctx: Ctx,
  repoInfo: RepoInfo,
  _isBare: boolean,
  projectName?: string,
): Promise<void> {
  const finalProjectName = projectName || getProjectName(repoInfo);

  ctx.logger.debug(`Setting up config, project name: ${finalProjectName}`);

  await setConfig("worktree-utils.project.name", finalProjectName);
  await setConfig("worktree-utils.wezterm.enabled", "true");
}

export async function create(
  ctx: Ctx & WithRepoInfo & WithConfig,
  branch: string,
  options: CreateOptions = {},
): Promise<void> {
  const { from, path, force = false, noWezterm = false, dryRun = false } =
    options;

  ctx.logger.debug(`Creating worktree for branch: ${branch}`);
  ctx.logger.debug(`Options: ${JSON.stringify(options, null, 2)}`);

  ctx.logger.debug(`Repo info: ${JSON.stringify(ctx.repoInfo, null, 2)}`);
  ctx.logger.debug(`Config: ${JSON.stringify(ctx.config, null, 2)}`);

  let baseBranch = from;
  if (!baseBranch) {
    const currentBranch = await getCurrentBranch();
    baseBranch = currentBranch || ctx.config.mainBranch;
  }

  ctx.logger.debug(`Base branch: ${baseBranch}`);

  const localExists = await branchExists(branch);
  const remoteExists = await remoteBranchExists(branch);

  if (localExists) {
    throw new Error(`Branch ${branch} already exists locally`);
  }

  let worktreePath = path;
  if (!worktreePath) {
    worktreePath = await calculateWorktreePath(branch, ctx.repoInfo);
  }

  if (dryRun) {
    console.log("🔍 DRY RUN - What would be done:");
    console.log("");
    console.log(`📝 Would create worktree for branch: ${branch}`);
    console.log(`   - From branch: ${baseBranch}`);
    console.log(`   - Worktree path: ${worktreePath}`);
    console.log(`   - Force: ${force ? "Yes" : "No"}`);
    console.log(
      `   - Wezterm integration: ${noWezterm ? "Disabled" : "Enabled"}`,
    );

    if (remoteExists) {
      console.log(`   - Source: origin/${branch} (remote branch exists)`);
    } else {
      console.log(`   - Source: ${baseBranch} (new branch)`);
    }

    if (ctx.config.filesToCopy.length > 0) {
      console.log(`   - Files to copy: ${ctx.config.filesToCopy.join(", ")}`);
    }

    if (ctx.config.hooks["before-create"]) {
      console.log(
        `   - Before-create hook: ${ctx.config.hooks["before-create"]}`,
      );
    }

    if (ctx.config.hooks["after-create"]) {
      console.log(
        `   - After-create hook: ${ctx.config.hooks["after-create"]}`,
      );
    }

    console.log("");
    console.log("💡 Run without --dry-run to create the worktree");
    return;
  }
  const currentPath = await getCurrentWorktreePath();
  const beforeCreateEnv = buildEnvVars({
    worktreeInfo: { path: currentPath, branch, isMain: false },
    repoInfo: ctx.repoInfo,
    projectName: ctx.config.projectName,
  });

  if (ctx.config.hooks["before-create"]) {
    await executeHook(
      ctx,
      "before-create",
      ctx.config.hooks["before-create"],
      { env: beforeCreateEnv, cwd: currentPath },
    );
  }

  if (remoteExists && !localExists) {
    ctx.logger.debug(`Creating tracking branch from origin/${branch}`);
    await createWorktree(ctx, branch, {
      from: `origin/${branch}`,
      path: worktreePath,
      force,
    });
  } else {
    ctx.logger.debug(`Creating branch from ${baseBranch}`);
    await createWorktree(ctx, branch, {
      from: baseBranch,
      path: worktreePath,
      force,
    });
  }

  if (ctx.config.filesToCopy.length > 0) {
    const currentWorktree = await getCurrentWorktreePath();
    await copyFiles(currentWorktree, worktreePath, {
      patterns: ctx.config.filesToCopy,
    });
  }
  const afterCreateEnv = buildEnvVars({
    worktreeInfo: { path: worktreePath, branch, isMain: false },
    repoInfo: ctx.repoInfo,
    projectName: ctx.config.projectName,
  });

  const shouldUseWezterm = !noWezterm && ctx.config.weztermEnabled &&
    isWezterm() &&
    await isWeztermAvailable();

  if (ctx.config.hooks["after-create"]) {
    // Execute after-create hook in current tab first
    await executeHook(
      ctx,
      "after-create",
      ctx.config.hooks["after-create"],
      { env: afterCreateEnv, cwd: worktreePath },
    );
  }

  if (shouldUseWezterm) {
    // Create WezTerm tab after hook execution
    await createTab(worktreePath);
  }

  console.log(`Created worktree ${branch} at ${worktreePath}`);
}

export async function list(ctx: Ctx, options: ListOptions = {}): Promise<void> {
  const { json = false } = options;

  ctx.logger.debug(`Listing worktrees, json: ${json}`);

  const worktrees = await getWorktrees(ctx);

  if (json) {
    console.log(JSON.stringify(worktrees, null, 2));
  } else {
    console.log("Worktrees:");
    for (const worktree of worktrees) {
      const marker = worktree.isMain ? " (main)" : "";
      console.log(`  ${worktree.branch}${marker}: ${worktree.path}`);
    }
  }
}

export async function open(
  ctx: Ctx & WithRepoInfo & WithConfig,
  branch: string,
  options: OpenOptions = {},
): Promise<void> {
  const { create: shouldCreate = false, noWezterm = false } = options;

  const worktrees = await getWorktrees(ctx);
  const worktree = worktrees.find((wt) => wt.branch === branch);

  if (!worktree) {
    if (shouldCreate) {
      await create(ctx, branch, { noWezterm: true });
      const newWorktrees = await getWorktrees(ctx);
      const newWorktree = newWorktrees.find((wt) => wt.branch === branch);
      if (newWorktree) {
        await open(ctx, branch, { noWezterm });
      }
      return;
    } else {
      throw new Error(`Worktree for branch ${branch} not found`);
    }
  }
  const currentPath = await getCurrentWorktreePath();
  const beforeOpenEnv = buildEnvVars({
    worktreeInfo: { path: currentPath, branch, isMain: false },
    repoInfo: ctx.repoInfo,
    projectName: ctx.config.projectName,
  });

  if (ctx.config.hooks["before-open"]) {
    await executeHook(
      ctx,
      "before-open",
      ctx.config.hooks["before-open"],
      { env: beforeOpenEnv, cwd: currentPath },
    );
  }

  if (
    !noWezterm && ctx.config.weztermEnabled && isWezterm() &&
    await isWeztermAvailable()
  ) {
    await createTab(worktree.path);
  }
  const afterOpenEnv = buildEnvVars({
    worktreeInfo: worktree,
    repoInfo: ctx.repoInfo,
    projectName: ctx.config.projectName,
  });

  if (ctx.config.hooks["after-open"]) {
    await executeHook(
      ctx,
      "after-open",
      ctx.config.hooks["after-open"],
      { env: afterOpenEnv, cwd: worktree.path },
    );
  }
}

export async function remove(
  ctx: Ctx & WithRepoInfo & WithConfig,
  branch: string | undefined,
  options: RemoveOptions = {},
): Promise<void> {
  const { force = false, keepBranch = false, dryRun = false } = options;

  let targetBranch = branch;
  if (!targetBranch) {
    // No branch specified, use current worktree
    const currentBranch = await getCurrentBranch();
    if (!currentBranch) {
      throw new Error("Not in a git repository or no current branch");
    }
    targetBranch = currentBranch;
  }

  const worktrees = await getWorktrees(ctx);
  const worktree = worktrees.find((wt) => wt.branch === targetBranch);

  if (!worktree) {
    throw new Error(`Worktree for branch ${targetBranch} not found`);
  }

  if (worktree.isMain) {
    throw new Error("Cannot remove main worktree");
  }

  if (dryRun) {
    console.log("🔍 DRY RUN - What would be done:");
    console.log("");
    console.log(`🗑️  Would remove worktree for branch: ${targetBranch}`);
    console.log(`   - Worktree path: ${worktree.path}`);
    console.log(`   - Force: ${force ? "Yes" : "No"}`);
    console.log(`   - Keep branch: ${keepBranch ? "Yes" : "No"}`);

    if (ctx.config.hooks["before-remove"]) {
      console.log(
        `   - Before-remove hook: ${ctx.config.hooks["before-remove"]}`,
      );
    }

    console.log("");
    console.log("💡 Run without --dry-run to remove the worktree");
    return;
  }

  const beforeRemoveEnv = buildEnvVars({
    worktreeInfo: worktree,
    repoInfo: ctx.repoInfo,
    projectName: ctx.config.projectName,
  });

  if (ctx.config.hooks["before-remove"]) {
    await executeHook(
      ctx,
      "before-remove",
      ctx.config.hooks["before-remove"],
      { env: beforeRemoveEnv, cwd: worktree.path },
    );
  }

  await removeWorktree(worktree.path, { force, keepBranch });

  console.log(`Removed worktree ${targetBranch}`);

  // Check if we're in the worktree that was just removed
  const currentPath = await getCurrentWorktreePath();
  const shouldCloseTab = currentPath === worktree.path;

  if (
    shouldCloseTab && ctx.config.weztermEnabled && isWezterm() &&
    await isWeztermAvailable()
  ) {
    // Close the current tab as the last action (kills the process)
    await closeCurrentTab();
  }
}

export async function run(
  ctx: Ctx & WithRepoInfo & WithConfig,
  command: string,
  options: RunOptions = {},
): Promise<void> {
  const { worktree } = options;

  let targetWorktree: WorktreeInfo;

  if (worktree) {
    const worktrees = await getWorktrees(ctx);
    const found = worktrees.find((wt) => wt.branch === worktree);
    if (!found) {
      throw new Error(`Worktree for branch ${worktree} not found`);
    }
    targetWorktree = found;
  } else {
    const currentPath = await getCurrentWorktreePath();
    const worktrees = await getWorktrees(ctx);
    const found = worktrees.find((wt) => wt.path === currentPath);
    if (!found) {
      throw new Error("Not in a worktree directory");
    }
    targetWorktree = found;
  }

  const env = buildEnvVars({
    worktreeInfo: targetWorktree,
    repoInfo: ctx.repoInfo,
    projectName: ctx.config.projectName,
  });

  await executeWithEnv(ctx, command, { env, cwd: targetWorktree.path });
}

function validateHookName(hookName: string): HookName {
  if (!VALID_HOOKS.includes(hookName as HookName)) {
    throw new Error(
      `Invalid hook name: ${hookName}. Valid hooks are: ${
        VALID_HOOKS.join(", ")
      }`,
    );
  }
  return hookName as HookName;
}

export async function listHooks(
  _ctx: Ctx,
  options: ListHooksOptions = {},
): Promise<void> {
  const { configured = false, json = false } = options;

  const hooks: Record<string, string | null> = {};

  for (const hookName of VALID_HOOKS) {
    const configKey = `worktree-utils.hook.${hookName}`;
    const command = await getConfig(configKey);
    hooks[hookName] = command || null;
  }

  if (configured) {
    // Filter out null values
    const configuredHooks: Record<string, string> = {};
    for (const [hookName, command] of Object.entries(hooks)) {
      if (command !== null) {
        configuredHooks[hookName] = command;
      }
    }

    if (json) {
      console.log(JSON.stringify(configuredHooks, null, 2));
    } else {
      if (Object.keys(configuredHooks).length === 0) {
        console.log("No hooks configured");
      } else {
        console.log("Configured hooks:");
        for (const [hookName, command] of Object.entries(configuredHooks)) {
          console.log(`  ${hookName}: ${command}`);
        }
      }
    }
  } else {
    if (json) {
      console.log(JSON.stringify(hooks, null, 2));
    } else {
      console.log("Hooks:");
      for (const [hookName, command] of Object.entries(hooks)) {
        const status = command || "Not configured";
        console.log(`  ${hookName}: ${status}`);
      }
    }
  }
}

export async function createHook(
  _ctx: Ctx,
  hookName: string,
  command: string,
  _options: CreateHookOptions = {},
): Promise<void> {
  const validHookName = validateHookName(hookName);
  const configKey = `worktree-utils.hook.${validHookName}`;

  await setConfig(configKey, command);
  console.log(`Created hook ${validHookName}: ${command}`);
}

export async function updateHook(
  _ctx: Ctx,
  hookName: string,
  command: string,
  _options: UpdateHookOptions = {},
): Promise<void> {
  const validHookName = validateHookName(hookName);
  const configKey = `worktree-utils.hook.${validHookName}`;

  // Check if hook exists
  const existingCommand = await getConfig(configKey);
  if (!existingCommand) {
    throw new Error(
      `Hook ${validHookName} does not exist. Use 'create' to create a new hook.`,
    );
  }

  await setConfig(configKey, command);
  console.log(`Updated hook ${validHookName}: ${command}`);
}

export async function deleteHook(
  _ctx: Ctx,
  hookName: string,
): Promise<void> {
  const validHookName = validateHookName(hookName);
  const configKey = `worktree-utils.hook.${validHookName}`;

  // Check if hook exists
  const existingCommand = await getConfig(configKey);
  if (!existingCommand) {
    throw new Error(`Hook ${validHookName} does not exist`);
  }

  await unsetConfig(configKey);
  console.log(`Deleted hook ${validHookName}`);
}

interface ExecuteHookOptions {
  readonly worktree?: string;
  readonly dryRun?: boolean;
}

export async function executeHookCommand(
  ctx: Ctx & WithRepoInfo & WithConfig,
  hookName: string,
  options: ExecuteHookOptions = {},
): Promise<void> {
  const { worktree, dryRun = false } = options;
  const validHookName = validateHookName(hookName);
  const configKey = `worktree-utils.hook.${validHookName}`;

  // Check if hook exists
  const hookCommand = await getConfig(configKey);
  if (!hookCommand) {
    throw new Error(`Hook ${validHookName} does not exist`);
  }

  let targetWorktree: WorktreeInfo;

  if (worktree) {
    const worktrees = await getWorktrees(ctx);
    const found = worktrees.find((wt) => wt.branch === worktree);
    if (!found) {
      throw new Error(`Worktree for branch ${worktree} not found`);
    }
    targetWorktree = found;
  } else {
    const currentPath = await getCurrentWorktreePath();
    const worktrees = await getWorktrees(ctx);
    const found = worktrees.find((wt) => wt.path === currentPath);
    if (!found) {
      throw new Error("Not in a worktree directory");
    }
    targetWorktree = found;
  }

  const env = buildEnvVars({
    worktreeInfo: targetWorktree,
    repoInfo: ctx.repoInfo,
    projectName: ctx.config.projectName,
  });

  if (dryRun) {
    console.log("🔍 DRY RUN - What would be executed:");
    console.log("");
    console.log(`🎣 Hook: ${validHookName}`);
    console.log(`   - Command: ${hookCommand}`);
    console.log(
      `   - Worktree: ${targetWorktree.branch} (${targetWorktree.path})`,
    );
    console.log(`   - Environment variables:`);
    for (const [key, value] of Object.entries(env)) {
      console.log(`     ${key}=${value}`);
    }
    console.log("");
    console.log("💡 Run without --dry-run to execute the hook");
    return;
  }

  console.log(
    `Executing hook ${validHookName} for worktree ${targetWorktree.branch}...`,
  );
  await executeHook(ctx, validHookName, hookCommand, {
    env,
    cwd: targetWorktree.path,
  });
  console.log(`Hook ${validHookName} executed successfully`);
}

interface EnvOptions {
  readonly shell?: string;
  readonly json?: boolean;
  readonly worktree?: string;
}

export async function env(
  ctx: Ctx & WithRepoInfo & WithConfig,
  variableName?: string,
  options: EnvOptions = {},
): Promise<void> {
  const { shell, json = false, worktree } = options;

  let targetWorktree: WorktreeInfo;

  if (worktree) {
    const worktrees = await getWorktrees(ctx);
    const found = worktrees.find((wt) => wt.branch === worktree);
    if (!found) {
      throw new Error(`Worktree for branch ${worktree} not found`);
    }
    targetWorktree = found;
  } else {
    const currentPath = await getCurrentWorktreePath();
    const worktrees = await getWorktrees(ctx);
    const found = worktrees.find((wt) => wt.path === currentPath);
    if (!found) {
      throw new Error("Not in a worktree directory");
    }
    targetWorktree = found;
  }

  const envVars = buildEnvVars({
    worktreeInfo: targetWorktree,
    repoInfo: ctx.repoInfo,
    projectName: ctx.config.projectName,
  });

  // If a specific variable is requested, just output its value
  if (variableName) {
    const value = envVars[variableName];
    if (value === undefined) {
      throw new Error(`Environment variable ${variableName} is not defined`);
    }
    console.log(value);
    return;
  }

  // Output all variables
  if (json) {
    console.log(JSON.stringify(envVars, null, 2));
    return;
  }

  if (shell) {
    // Output in shell format
    for (const [key, value] of Object.entries(envVars)) {
      if (shell === "fish") {
        console.log(`set -gx ${key} "${value}";`);
      } else {
        // Default to sh/bash format
        console.log(`export ${key}="${value}";`);
      }
    }
    return;
  }

  // Default: simple key=value format
  for (const [key, value] of Object.entries(envVars)) {
    console.log(`${key}=${value}`);
  }
}
