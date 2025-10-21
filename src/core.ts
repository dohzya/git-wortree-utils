// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { join, relative, resolve } from "@std/path";
import {
  branchExists,
  cloneRepo,
  createInitialCommit,
  createWorktree,
  deleteBranch,
  detectRepo,
  getConfig,
  getConfigAll,
  getCurrentBranch,
  getCurrentWorktreePath,
  getWorktrees,
  initRepo,
  isGitRepo,
  remoteBranchExists,
  removeWorktree,
  type RepoInfo,
  setConfig,
  setConfigAppend,
  setConfigWithGitDir,
  unsetConfig,
  unsetConfigAll,
  type WorktreeInfo,
} from "./git.ts";
import {
  closeCurrentTab,
  createAndActivateTab,
  isWezterm,
  isWeztermAvailable,
} from "./wezterm.ts";
import {
  buildEnvVars,
  copyFiles,
  executeWithEnv,
  getProjectName,
  printRaw,
} from "./system.ts";
import type { Ctx, WithConfig, WithRepoInfo } from "./ctx.ts";
import $ from "dax";

export interface Config {
  readonly projectName: string;
  readonly filesToCopy: string[];
  readonly hooks: {
    readonly "before-create"?: string;
    readonly "after-create"?: string;
    readonly "before-open"?: string;
    readonly "after-open"?: string;
    readonly "before-remove"?: string;
    readonly "after-remove"?: string;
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

const VALID_HOOKS = [
  "before-create",
  "after-create",
  "before-open",
  "after-open",
  "before-remove",
  "after-remove",
] as const;

type HookName = typeof VALID_HOOKS[number];

async function resolveTargetWorktree(
  ctx: Ctx,
  worktreeBranch?: string,
): Promise<WorktreeInfo> {
  if (worktreeBranch) {
    const worktrees = await getWorktrees(ctx, Deno.cwd());
    const found = worktrees.find((wt) => wt.branch === worktreeBranch);
    if (!found) {
      throw new Error(`Worktree for branch ${worktreeBranch} not found`);
    }
    return found;
  } else {
    const currentPath = await getCurrentWorktreePath(Deno.cwd());
    const worktrees = await getWorktrees(ctx, Deno.cwd());
    const found = worktrees.find((wt) => wt.path === currentPath);
    if (!found) {
      throw new Error("Not in a worktree directory");
    }
    return found;
  }
}

export async function loadConfig(repoInfo: RepoInfo): Promise<Config> {
  const projectName =
    await getConfig("worktree-utils.project.name", {}, repoInfo.mainPath) ||
    getProjectName(repoInfo);
  const filesToCopyStr =
    await getConfig("worktree-utils.files-to-copy", {}, repoInfo.mainPath) ||
    "";
  const filesToCopy = filesToCopyStr
    ? filesToCopyStr.split(",").map((s) => s.trim())
    : [];

  const hooks = {
    "before-create": (await getConfigAll(
      "worktree-utils.hook.before-create",
      repoInfo.mainPath,
    )).join(" && "),
    "after-create": (await getConfigAll(
      "worktree-utils.hook.after-create",
      repoInfo.mainPath,
    )).join(" && "),
    "before-open": (await getConfigAll(
      "worktree-utils.hook.before-open",
      repoInfo.mainPath,
    )).join(" && "),
    "after-open": (await getConfigAll(
      "worktree-utils.hook.after-open",
      repoInfo.mainPath,
    )).join(" && "),
    "before-remove": (await getConfigAll(
      "worktree-utils.hook.before-remove",
      repoInfo.mainPath,
    )).join(" && "),
    "after-remove": (await getConfigAll(
      "worktree-utils.hook.after-remove",
      repoInfo.mainPath,
    )).join(" && "),
  };

  const weztermEnabled = (await getConfig("worktree-utils.wezterm.enabled", {
    defaultValue: "true",
  }, repoInfo.mainPath)) === "true";
  const mainBranch = await getConfig(
    "init.defaultBranch",
    { defaultValue: "main" },
    repoInfo.mainPath,
  ) || "main";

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

  ctx.logger.info(
    `Executing ${hookName} hook in ${options.cwd || "current directory"}...`,
  );
  await executeWithEnv(ctx, hook, options);
}

async function calculateWorktreePath(
  branch: string,
  repoInfo: RepoInfo,
): Promise<string> {
  const currentPath = await getCurrentWorktreePath(repoInfo.mainPath);
  const relativePath = relative(currentPath, repoInfo.root);
  return resolve(join(relativePath || "../", branch));
}

export async function clone(
  ctx: Ctx,
  url: string,
  options: CloneOptions = {},
): Promise<void> {
  const { bare = false, path } = options;

  await cloneRepo(url, Deno.cwd(), path, bare);

  if (path) {
    Deno.chdir(path);
  }
  const repoInfo = await detectRepo(ctx, Deno.cwd());
  await setupConfig(ctx, repoInfo, bare);
}

export async function init(ctx: Ctx, options: InitOptions = {}): Promise<void> {
  const { bare = false, path, project } = options;

  ctx.logger.debug(
    `Initializing repository, bare: ${bare}, path: ${path}, project: ${project}`,
  );

  const defaultBranch = await getConfig(
    "init.defaultBranch",
    { defaultValue: "main" },
    Deno.cwd(),
  ) || "main";

  if (bare) {
    const repoName = path || ".";
    const barePath = join(repoName, "bare.git");
    const mainPath = join(repoName, defaultBranch);

    ctx.logger.debug(`Creating bare repo at: ${barePath}`);
    await initRepo(barePath, true, Deno.cwd());

    await setConfigWithGitDir(
      barePath,
      "user.name",
      "Git Worktree Utils",
      Deno.cwd(),
    );
    await setConfigWithGitDir(
      barePath,
      "user.email",
      "git-worktree-utils@localhost",
      Deno.cwd(),
    );

    ctx.logger.debug(`Creating main worktree at: ${mainPath}`);
    await $`git --git-dir=${barePath} worktree add --orphan ${mainPath}`.cwd(
      Deno.cwd(),
    );

    await $`cd ${mainPath} && git branch -m ${defaultBranch}`.cwd(Deno.cwd());

    ctx.logger.debug(`Creating initial commit in worktree`);
    await createInitialCommit(mainPath, Deno.cwd());

    Deno.chdir(mainPath);
  } else {
    const repoName = path || ".";
    const mainPath = join(repoName, defaultBranch);

    ctx.logger.debug(`Creating classic repo at: ${mainPath}`);
    await initRepo(mainPath, false, Deno.cwd());

    Deno.chdir(mainPath);
  }

  const repoInfo = await detectRepo(ctx, Deno.cwd());
  await setupConfig(ctx, repoInfo, bare, project);
}

export async function convert(
  ctx: Ctx & WithRepoInfo,
  options: ConvertOptions = {},
): Promise<void> {
  if (!(await isGitRepo(Deno.cwd()))) {
    throw new Error("Not in a git repository");
  }

  const { bare = false, configOnly = false, project, dryRun = false } = options;

  if (dryRun) {
    ctx.logger.info("🔍 DRY RUN - What would be done:");
    ctx.logger.info("");

    if (configOnly) {
      ctx.logger.info("📝 Would add git-worktree-utils configuration:");
      ctx.logger.info(
        `   - worktree-utils.project.name: "${
          project || getProjectName(ctx.repoInfo)
        }"`,
      );
      ctx.logger.info(`   - worktree-utils.wezterm.enabled: "true"`);
      ctx.logger.info("");
      ctx.logger.info("✅ No repository structure changes would be made");
    } else if (bare) {
      ctx.logger.info("❌ Bare conversion is not yet implemented");
    } else {
      ctx.logger.info("📝 Would add git-worktree-utils configuration:");
      ctx.logger.info(
        `   - worktree-utils.project.name: "${
          project || getProjectName(ctx.repoInfo)
        }"`,
      );
      ctx.logger.info(`   - worktree-utils.wezterm.enabled: "true"`);
      ctx.logger.info("");
      ctx.logger.info("✅ No repository structure changes would be made");
    }

    ctx.logger.info("");
    ctx.logger.info("💡 Run without --dry-run to apply these changes");
    return;
  }

  if (configOnly) {
    await setupConfig(ctx, ctx.repoInfo, bare, project);
    ctx.logger.info(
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

  await setConfig(
    "worktree-utils.project.name",
    finalProjectName,
    repoInfo.mainPath,
  );
  await setConfig("worktree-utils.wezterm.enabled", "true", repoInfo.mainPath);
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
    const currentBranch = await getCurrentBranch(ctx.repoInfo.mainPath);
    baseBranch = currentBranch || ctx.config.mainBranch;
  }

  ctx.logger.debug(`Base branch: ${baseBranch}`);

  const localExists = await branchExists(branch, ctx.repoInfo.mainPath);
  const remoteExists = await remoteBranchExists(branch, ctx.repoInfo.mainPath);

  if (from && localExists) {
    throw new Error(
      `Branch ${branch} already exists locally and upstream branch specified`,
    );
  }

  const worktreePath = path
    ? resolve(path)
    : await calculateWorktreePath(branch, ctx.repoInfo);

  if (dryRun) {
    ctx.logger.info("🔍 DRY RUN - What would be done:");
    ctx.logger.info("");
    ctx.logger.info(`📝 Would create worktree for branch: ${branch}`);
    ctx.logger.info(`   - From branch: ${baseBranch}`);
    ctx.logger.info(`   - Worktree path: ${worktreePath}`);
    ctx.logger.info(`   - Force: ${force ? "Yes" : "No"}`);
    ctx.logger.info(
      `   - Wezterm integration: ${noWezterm ? "Disabled" : "Enabled"}`,
    );

    if (localExists) {
      ctx.logger.info(`   - Source: ${branch} (existing local branch)`);
    } else if (remoteExists) {
      ctx.logger.info(`   - Source: origin/${branch} (remote branch exists)`);
    } else {
      ctx.logger.info(`   - Source: ${baseBranch} (new branch)`);
    }

    if (ctx.config.filesToCopy.length > 0) {
      ctx.logger.info(
        `   - Files to copy: ${ctx.config.filesToCopy.join(", ")}`,
      );
    }

    if (ctx.config.hooks["before-create"]) {
      ctx.logger.info(
        `   - Before-create hook: ${ctx.config.hooks["before-create"]}`,
      );
    }

    if (ctx.config.hooks["after-create"]) {
      ctx.logger.info(
        `   - After-create hook: ${ctx.config.hooks["after-create"]}`,
      );
    }

    ctx.logger.info("");
    ctx.logger.info("💡 Run without --dry-run to create the worktree");
    return;
  }
  const currentPath = await getCurrentWorktreePath(ctx.repoInfo.mainPath);

  if (ctx.config.hooks["before-create"]) {
    const beforeCreateEnv = buildEnvVars({
      worktreeInfo: { path: currentPath, branch, isMain: false },
      repoInfo: ctx.repoInfo,
      projectName: ctx.config.projectName,
    });
    await executeHook(
      ctx,
      "before-create",
      ctx.config.hooks["before-create"],
      { env: beforeCreateEnv, cwd: currentPath },
    );
  }

  if (localExists) {
    ctx.logger.debug(`Creating worktree for existing branch ${branch}`);
    await createWorktree(ctx, branch, {
      path: worktreePath,
      force,
    }, ctx.repoInfo.mainPath);
  } else if (remoteExists) {
    ctx.logger.debug(`Creating tracking branch from origin/${branch}`);
    await createWorktree(ctx, branch, {
      from: `origin/${branch}`,
      path: worktreePath,
      force,
    }, ctx.repoInfo.mainPath);
  } else {
    ctx.logger.debug(`Creating branch from ${baseBranch}`);
    await createWorktree(ctx, branch, {
      from: baseBranch,
      path: worktreePath,
      force,
    }, ctx.repoInfo.mainPath);
  }

  await $`ls`.cwd(worktreePath).stdout("inherit").stderr("inherit");

  if (ctx.config.filesToCopy.length > 0) {
    const currentWorktree = await getCurrentWorktreePath(ctx.repoInfo.mainPath);
    await copyFiles(currentWorktree, worktreePath, {
      patterns: ctx.config.filesToCopy,
    });
  }

  if (ctx.config.hooks["after-create"]) {
    const afterCreateEnv = buildEnvVars({
      worktreeInfo: { path: worktreePath, branch, isMain: false },
      repoInfo: ctx.repoInfo,
      projectName: ctx.config.projectName,
    });
    await executeHook(
      ctx,
      "after-create",
      ctx.config.hooks["after-create"],
      { env: afterCreateEnv, cwd: worktreePath },
    );
  }

  const shouldUseWezterm = !noWezterm && ctx.config.weztermEnabled &&
    isWezterm() &&
    await isWeztermAvailable();
  if (shouldUseWezterm) {
    await createAndActivateTab(ctx, worktreePath);
  }

  ctx.logger.info(`Created worktree ${branch} at ${worktreePath}`);
}

export async function list(ctx: Ctx, options: ListOptions = {}): Promise<void> {
  const { json = false } = options;

  ctx.logger.debug(`Listing worktrees, json: ${json}`);

  const worktrees = await getWorktrees(ctx, Deno.cwd());

  if (json) {
    ctx.logger.info(JSON.stringify(worktrees, null, 2));
  } else {
    ctx.logger.info("Worktrees:");
    for (const worktree of worktrees) {
      const marker = worktree.isMain ? " (main)" : "";
      ctx.logger.info(`  ${worktree.branch}${marker}: ${worktree.path}`);
    }
  }
}

export async function open(
  ctx: Ctx & WithRepoInfo & WithConfig,
  branch: string,
  options: OpenOptions = {},
): Promise<void> {
  const { create: shouldCreate = false, noWezterm = false } = options;

  const worktrees = await getWorktrees(ctx, Deno.cwd());
  const worktree = worktrees.find((wt) => wt.branch === branch);

  if (!worktree) {
    if (shouldCreate) {
      await create(ctx, branch, { noWezterm: true });
      const newWorktrees = await getWorktrees(ctx, Deno.cwd());
      const newWorktree = newWorktrees.find((wt) => wt.branch === branch);
      if (newWorktree) {
        await open(ctx, branch, { noWezterm });
      }
      return;
    } else {
      throw new Error(`Worktree for branch ${branch} not found`);
    }
  }
  ctx.logger.debug(
    `open function - worktree found: ${worktree.branch} at ${worktree.path}`,
  );
  const currentPath = await getCurrentWorktreePath(Deno.cwd());
  ctx.logger.debug(`open function - currentPath: ${currentPath}`);
  const beforeOpenEnv = buildEnvVars({
    worktreeInfo: { path: currentPath, branch, isMain: false },
    repoInfo: ctx.repoInfo,
    projectName: ctx.config.projectName,
  });
  ctx.logger.debug(`open function - beforeOpenEnv built`);

  if (ctx.config.hooks["before-open"]) {
    ctx.logger.debug(`open function - executing before-open hook`);
    await executeHook(
      ctx,
      "before-open",
      ctx.config.hooks["before-open"],
      { env: beforeOpenEnv, cwd: currentPath },
    );
    ctx.logger.debug(`open function - before-open hook completed`);
  } else {
    ctx.logger.debug(`open function - no before-open hook configured`);
  }

  ctx.logger.debug(`open function - checking WezTerm conditions`);
  ctx.logger.debug(`open function - noWezterm: ${noWezterm}`);
  ctx.logger.debug(
    `open function - weztermEnabled: ${ctx.config.weztermEnabled}`,
  );
  ctx.logger.debug(`open function - isWezterm(): ${isWezterm()}`);

  const weztermAvailable = await isWeztermAvailable();
  ctx.logger.debug(`open function - isWeztermAvailable(): ${weztermAvailable}`);

  if (
    !noWezterm && ctx.config.weztermEnabled && isWezterm() &&
    weztermAvailable
  ) {
    ctx.logger.debug(`open function - WezTerm conditions met, creating tab`);
    const absolutePath = resolve(worktree.path);
    ctx.logger.debug(`open function - worktree.path: ${worktree.path}`);
    ctx.logger.debug(`open function - absolutePath: ${absolutePath}`);
    ctx.logger.debug(
      `open function - calling createAndActivateTab with: ${absolutePath}`,
    );
    await createAndActivateTab(ctx, absolutePath);
    ctx.logger.debug(`open function - createAndActivateTab completed`);
  } else {
    ctx.logger.debug(
      `open function - WezTerm conditions not met, skipping tab creation`,
    );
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

  if (dryRun) {
    ctx.logger.info("🔍 DRY RUN - What would be done:");
    ctx.logger.info("");
    ctx.logger.info(`🗑️  Would remove worktree for branch: ${targetBranch}`);
    ctx.logger.info(`   - Worktree path: ${worktree.path}`);
    ctx.logger.info(`   - Force: ${force ? "Yes" : "No"}`);
    ctx.logger.info(`   - Keep branch: ${keepBranch ? "Yes" : "No"}`);

    if (ctx.config.hooks["before-remove"]) {
      ctx.logger.info(
        `   - Before-remove hook: ${ctx.config.hooks["before-remove"]}`,
      );
    }

    if (ctx.config.hooks["after-remove"]) {
      ctx.logger.info(
        `   - After-remove hook: ${
          ctx.config.hooks["after-remove"]
        } (in main worktree)`,
      );
    }

    ctx.logger.info("");
    ctx.logger.info("💡 Run without --dry-run to remove the worktree");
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
    ctx.repoInfo.mainPath,
  );

  if (!keepBranch) {
    ctx.logger.debug(`🗑️  Deleting branch: ${targetBranch}`);
    await deleteBranch(targetBranch, ctx.repoInfo.mainPath);
  } else {
    ctx.logger.debug(`✅ Keeping branch: ${targetBranch}`);
  }

  if (ctx.config.hooks["after-remove"]) {
    const afterRemoveEnv = buildEnvVars({
      worktreeInfo: worktree,
      repoInfo: ctx.repoInfo,
      projectName: ctx.config.projectName,
    });
    await executeHook(
      ctx,
      "after-remove",
      ctx.config.hooks["after-remove"],
      { env: afterRemoveEnv, cwd: ctx.repoInfo.mainPath },
    );
  }

  ctx.logger.info(`Removed worktree ${targetBranch}`);

  const isWeztermEnv = isWezterm();
  const isWeztermAvail = await isWeztermAvailable();

  ctx.logger.debug(`🚪 Tab closing conditions:`);
  ctx.logger.debug(`   - shouldCloseTab: ${shouldCloseTab}`);
  ctx.logger.debug(
    `   - ctx.config.weztermEnabled: ${ctx.config.weztermEnabled}`,
  );
  ctx.logger.debug(`   - isWezterm(): ${isWeztermEnv}`);
  ctx.logger.debug(`   - isWeztermAvailable(): ${isWeztermAvail}`);

  if (
    shouldCloseTab && ctx.config.weztermEnabled && isWeztermEnv &&
    isWeztermAvail
  ) {
    ctx.logger.debug(`🚪 Closing current tab (worktree was removed)`);
    // Close the current tab as the last action (kills the process)
    await closeCurrentTab();
  } else if (shouldCloseTab) {
    ctx.logger.debug(
      `⚠️  Would close tab but WezTerm not available or disabled`,
    );
  }
}

export async function run(
  ctx: Ctx & WithRepoInfo & WithConfig,
  command: string,
  options: RunOptions = {},
): Promise<void> {
  const { worktree } = options;

  const targetWorktree = await resolveTargetWorktree(ctx, worktree);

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
  ctx: Ctx,
  options: ListHooksOptions = {},
): Promise<void> {
  const { configured = false, json = false } = options;

  const hooks: Record<string, string | null> = {};

  for (const hookName of VALID_HOOKS) {
    const configKey = `worktree-utils.hook.${hookName}`;
    const commands = await getConfigAll(configKey, Deno.cwd());
    hooks[hookName] = commands.length > 0 ? commands.join(" && ") : null;
  }

  if (configured) {
    const configuredHooks: Record<string, string> = {};
    for (const [hookName, command] of Object.entries(hooks)) {
      if (command !== null) {
        configuredHooks[hookName] = command;
      }
    }

    if (json) {
      ctx.logger.info(JSON.stringify(configuredHooks, null, 2));
    } else {
      if (Object.keys(configuredHooks).length === 0) {
        ctx.logger.info("No hooks configured");
      } else {
        ctx.logger.info("Configured hooks:");
        const hookNames = Object.keys(configuredHooks);
        const maxNameWidth = Math.max(...hookNames.map((name) => name.length));
        for (const [hookName, command] of Object.entries(configuredHooks)) {
          const paddedName = hookName.padEnd(maxNameWidth);
          ctx.logger.info(`  ${paddedName} ${command}`);
        }
      }
    }
  } else {
    if (json) {
      ctx.logger.info(JSON.stringify(hooks, null, 2));
    } else {
      ctx.logger.info("Hooks:");
      const hookNames = Object.keys(hooks);
      const maxNameWidth = Math.max(...hookNames.map((name) => name.length));
      for (const [hookName, command] of Object.entries(hooks)) {
        const status = command || "Not configured";
        const paddedName = hookName.padEnd(maxNameWidth);
        ctx.logger.info(`  ${paddedName} ${status}`);
      }
    }
  }
}

export async function createHook(
  ctx: Ctx,
  hookName: string,
  command: string,
  options: { force?: boolean } = {},
): Promise<void> {
  const validHookName = validateHookName(hookName);
  const configKey = `worktree-utils.hook.${validHookName}`;

  // Check if hook already exists
  const existingCommands = await getConfigAll(configKey, Deno.cwd());
  if (existingCommands.length > 0 && !options.force) {
    throw new Error(
      `Hook ${validHookName} already exists. Use -f to force overwrite or use 'append' to add commands.`,
    );
  }

  // If force, remove existing commands first
  if (options.force && existingCommands.length > 0) {
    await unsetConfigAll(configKey, Deno.cwd());
  }

  await setConfig(configKey, command, Deno.cwd());
  ctx.logger.info(`Created hook ${validHookName}: ${command}`);
}

export async function appendHook(
  ctx: Ctx,
  hookName: string,
  command: string,
  options: { allowEmpty?: boolean } = {},
): Promise<void> {
  const validHookName = validateHookName(hookName);
  const configKey = `worktree-utils.hook.${validHookName}`;

  // Check if hook exists
  const existingCommands = await getConfigAll(configKey, Deno.cwd());
  if (existingCommands.length === 0 && !options.allowEmpty) {
    throw new Error(
      `Hook ${validHookName} does not exist. Use 'create' to create a new hook or --allow-empty to append anyway.`,
    );
  }

  await setConfigAppend(configKey, command, Deno.cwd());
  ctx.logger.info(`Appended command to hook ${validHookName}: ${command}`);
}

export async function deleteHook(
  ctx: Ctx,
  hookName: string,
): Promise<void> {
  const validHookName = validateHookName(hookName);
  const configKey = `worktree-utils.hook.${validHookName}`;

  const existingCommand = await getConfig(configKey, {}, Deno.cwd());
  if (!existingCommand) {
    throw new Error(`Hook ${validHookName} does not exist`);
  }

  await unsetConfig(configKey, Deno.cwd());
  ctx.logger.info(`Deleted hook ${validHookName}`);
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

  const hookCommands = await getConfigAll(configKey, Deno.cwd());
  if (hookCommands.length === 0) {
    throw new Error(`Hook ${validHookName} does not exist`);
  }
  const hookCommand = hookCommands.join(" && ");

  const targetWorktree = await resolveTargetWorktree(ctx, worktree);

  const env = buildEnvVars({
    worktreeInfo: targetWorktree,
    repoInfo: ctx.repoInfo,
    projectName: ctx.config.projectName,
  });

  if (dryRun) {
    ctx.logger.info("🔍 DRY RUN - What would be executed:");
    ctx.logger.info("");
    ctx.logger.info(`🎣 Hook: ${validHookName}`);
    ctx.logger.info(`   - Command: ${hookCommand}`);
    ctx.logger.info(
      `   - Worktree: ${targetWorktree.branch} (${targetWorktree.path})`,
    );
    ctx.logger.info(`   - Environment variables:`);
    for (const [key, value] of Object.entries(env)) {
      ctx.logger.info(`     ${key}=${value}`);
    }
    ctx.logger.info("");
    ctx.logger.info("💡 Run without --dry-run to execute the hook");
    return;
  }

  ctx.logger.info(
    `Executing hook ${validHookName} for worktree ${targetWorktree.branch}...`,
  );
  await executeHook(ctx, validHookName, hookCommand, {
    env,
    cwd: targetWorktree.path,
  });
  ctx.logger.info(`Hook ${validHookName} executed successfully`);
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
  // Use printRaw instead of ctx.logger because output must be printed as-is
  // for shell parsing, JSON output, or direct variable access
  const { shell, json = false, worktree } = options;

  const targetWorktree = await resolveTargetWorktree(ctx, worktree);

  const envVars = buildEnvVars({
    worktreeInfo: targetWorktree,
    repoInfo: ctx.repoInfo,
    projectName: ctx.config.projectName,
  });

  if (variableName) {
    const value = envVars[variableName];
    if (value === undefined) {
      throw new Error(`Environment variable ${variableName} is not defined`);
    }
    printRaw(value);
    return;
  }

  if (json) {
    printRaw(JSON.stringify(envVars, null, 2));
    return;
  }

  if (shell) {
    for (const [key, value] of Object.entries(envVars)) {
      if (shell === "fish") {
        printRaw(`set -gx ${key} "${value}";`);
      } else {
        printRaw(`export ${key}="${value}";`);
      }
    }
    return;
  }

  for (const [key, value] of Object.entries(envVars)) {
    printRaw(`${key}=${value}`);
  }
}
