// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { join, relative } from "@std/path";
import { getLogger } from "@std/log";
import { $ } from "dax";
import {
  branchExists,
  cloneRepo,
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

async function executeHook(
  hookName: keyof Config["hooks"],
  hook: string,
  env: Record<string, string>,
  cwd?: string,
): Promise<void> {
  if (!hook) return;

  console.log(`Executing ${hookName} hook...`);
  await executeWithEnv(hook, env, cwd);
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
  url: string,
  options: CloneOptions = {},
): Promise<void> {
  const { bare = false, path } = options;

  await cloneRepo(url, path, bare);

  if (path) {
    Deno.chdir(path);
  }
  const repoInfo = await detectRepo();
  await setupConfig(repoInfo, bare);
}

export async function init(options: InitOptions = {}): Promise<void> {
  const logger = getLogger();
  const { bare = false, path, project } = options;

  logger.debug(
    `Initializing repository, bare: ${bare}, path: ${path}, project: ${project}`,
  );

  if (bare) {
    const repoName = path || ".";
    const barePath = join(repoName, "bare.git");
    const mainPath = join(repoName, "main");

    logger.debug(`Creating bare repo at: ${barePath}`);
    await initRepo(barePath, true);

    await $`git --git-dir=${barePath} config user.name "Git Worktree Utils"`;
    await $`git --git-dir=${barePath} config user.email "git-worktree-utils@localhost"`;

    logger.debug(`Creating main worktree at: ${mainPath}`);
    await $`git --git-dir=${barePath} worktree add ${mainPath}`;

    logger.debug(`Creating initial commit in worktree`);
    await $`cd ${mainPath} && git commit --allow-empty -m "Initial commit"`;

    Deno.chdir(mainPath);
  } else {
    const repoName = path || ".";
    const mainPath = join(repoName, "main");

    logger.debug(`Creating classic repo at: ${mainPath}`);
    await initRepo(mainPath, false);

    Deno.chdir(mainPath);
  }

  const repoInfo = await detectRepo();
  await setupConfig(repoInfo, bare, project);
}

export async function convert(options: ConvertOptions = {}): Promise<void> {
  if (!(await isGitRepo())) {
    throw new Error("Not in a git repository");
  }

  const { bare = false, configOnly = false, project, dryRun = false } = options;
  const repoInfo = await detectRepo();
  const _logger = getLogger();

  if (dryRun) {
    console.log("🔍 DRY RUN - What would be done:");
    console.log("");

    if (configOnly) {
      console.log("📝 Would add git-worktree-utils configuration:");
      console.log(
        `   - worktree-utils.project.name: "${
          project || getProjectName(repoInfo)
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
          project || getProjectName(repoInfo)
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
    await setupConfig(repoInfo, bare, project);
    console.log(
      "Added git-worktree-utils configuration to existing repository",
    );
    return;
  }

  if (bare) {
    throw new Error("Bare conversion not yet implemented");
  }

  await setupConfig(repoInfo, bare, project);
}

async function setupConfig(
  repoInfo: RepoInfo,
  _isBare: boolean,
  projectName?: string,
): Promise<void> {
  const logger = getLogger();
  const finalProjectName = projectName || getProjectName(repoInfo);

  logger.debug(`Setting up config, project name: ${finalProjectName}`);

  await setConfig("worktree-utils.project.name", finalProjectName);
  await setConfig("worktree-utils.wezterm.enabled", "true");
}

export async function create(
  branch: string,
  options: CreateOptions = {},
): Promise<void> {
  const logger = getLogger();
  const { from, path, force = false, noWezterm = false, dryRun = false } =
    options;

  logger.debug(`Creating worktree for branch: ${branch}`);
  logger.debug(`Options: ${JSON.stringify(options, null, 2)}`);

  const repoInfo = await detectRepo();
  logger.debug(`Repo info: ${JSON.stringify(repoInfo, null, 2)}`);

  const config = await loadConfig(repoInfo);
  logger.debug(`Config: ${JSON.stringify(config, null, 2)}`);

  let baseBranch = from;
  if (!baseBranch) {
    const currentBranch = await getCurrentBranch();
    baseBranch = currentBranch || config.mainBranch;
  }

  logger.debug(`Base branch: ${baseBranch}`);

  const localExists = await branchExists(branch);
  const remoteExists = await remoteBranchExists(branch);

  if (localExists) {
    throw new Error(`Branch ${branch} already exists locally`);
  }

  let worktreePath = path;
  if (!worktreePath) {
    worktreePath = await calculateWorktreePath(branch, repoInfo);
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

    if (config.filesToCopy.length > 0) {
      console.log(`   - Files to copy: ${config.filesToCopy.join(", ")}`);
    }

    if (config.hooks["before-create"]) {
      console.log(`   - Before-create hook: ${config.hooks["before-create"]}`);
    }

    if (config.hooks["after-create"]) {
      console.log(`   - After-create hook: ${config.hooks["after-create"]}`);
    }

    console.log("");
    console.log("💡 Run without --dry-run to create the worktree");
    return;
  }
  const currentPath = await getCurrentWorktreePath();
  const beforeCreateEnv = buildEnvVars({
    worktreeInfo: { path: currentPath, branch, isMain: false },
    repoInfo,
    projectName: config.projectName,
  });

  if (config.hooks["before-create"]) {
    await executeHook(
      "before-create",
      config.hooks["before-create"],
      beforeCreateEnv,
      currentPath,
    );
  }

  if (remoteExists && !localExists) {
    logger.debug(`Creating tracking branch from origin/${branch}`);
    await createWorktree(branch, {
      from: `origin/${branch}`,
      path: worktreePath,
      force,
    });
  } else {
    logger.debug(`Creating branch from ${baseBranch}`);
    await createWorktree(branch, {
      from: baseBranch,
      path: worktreePath,
      force,
    });
  }

  if (config.filesToCopy.length > 0) {
    const currentWorktree = await getCurrentWorktreePath();
    await copyFiles(currentWorktree, worktreePath, {
      patterns: config.filesToCopy,
    });
  }
  const afterCreateEnv = buildEnvVars({
    worktreeInfo: { path: worktreePath, branch, isMain: false },
    repoInfo,
    projectName: config.projectName,
  });

  if (config.hooks["after-create"]) {
    await executeHook(
      "after-create",
      config.hooks["after-create"],
      afterCreateEnv,
      worktreePath,
    );
  }

  if (
    !noWezterm && config.weztermEnabled && isWezterm() &&
    await isWeztermAvailable()
  ) {
    await createTab(worktreePath);
  }

  console.log(`Created worktree ${branch} at ${worktreePath}`);
}

export async function list(options: ListOptions = {}): Promise<void> {
  const logger = getLogger();
  const { json = false } = options;

  logger.debug(`Listing worktrees, json: ${json}`);

  const worktrees = await getWorktrees();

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
  branch: string,
  options: OpenOptions = {},
): Promise<void> {
  const { create: shouldCreate = false, noWezterm = false } = options;

  const repoInfo = await detectRepo();
  const config = await loadConfig(repoInfo);

  const worktrees = await getWorktrees();
  const worktree = worktrees.find((wt) => wt.branch === branch);

  if (!worktree) {
    if (shouldCreate) {
      await create(branch, { noWezterm: true });
      const newWorktrees = await getWorktrees();
      const newWorktree = newWorktrees.find((wt) => wt.branch === branch);
      if (newWorktree) {
        await open(branch, { noWezterm });
      }
      return;
    } else {
      throw new Error(`Worktree for branch ${branch} not found`);
    }
  }
  const currentPath = await getCurrentWorktreePath();
  const beforeOpenEnv = buildEnvVars({
    worktreeInfo: { path: currentPath, branch, isMain: false },
    repoInfo,
    projectName: config.projectName,
  });

  if (config.hooks["before-open"]) {
    await executeHook(
      "before-open",
      config.hooks["before-open"],
      beforeOpenEnv,
      currentPath,
    );
  }

  if (
    !noWezterm && config.weztermEnabled && isWezterm() &&
    await isWeztermAvailable()
  ) {
    await createTab(worktree.path);
  }
  const afterOpenEnv = buildEnvVars({
    worktreeInfo: worktree,
    repoInfo,
    projectName: config.projectName,
  });

  if (config.hooks["after-open"]) {
    await executeHook(
      "after-open",
      config.hooks["after-open"],
      afterOpenEnv,
      worktree.path,
    );
  }
}

export async function remove(
  branch: string | undefined,
  options: RemoveOptions = {},
): Promise<void> {
  const { force = false, keepBranch = false, dryRun = false } = options;

  const repoInfo = await detectRepo();
  const config = await loadConfig(repoInfo);

  let targetBranch = branch;
  if (!targetBranch) {
    // No branch specified, use current worktree
    const currentBranch = await getCurrentBranch();
    if (!currentBranch) {
      throw new Error("Not in a git repository or no current branch");
    }
    targetBranch = currentBranch;
  }

  const worktrees = await getWorktrees();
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

    if (config.hooks["before-remove"]) {
      console.log(`   - Before-remove hook: ${config.hooks["before-remove"]}`);
    }

    console.log("");
    console.log("💡 Run without --dry-run to remove the worktree");
    return;
  }

  const beforeRemoveEnv = buildEnvVars({
    worktreeInfo: worktree,
    repoInfo,
    projectName: config.projectName,
  });

  if (config.hooks["before-remove"]) {
    await executeHook(
      "before-remove",
      config.hooks["before-remove"],
      beforeRemoveEnv,
      worktree.path,
    );
  }

  await removeWorktree(worktree.path, { force, keepBranch });

  console.log(`Removed worktree ${targetBranch}`);

  // Check if we're in the worktree that was just removed
  const currentPath = await getCurrentWorktreePath();
  const shouldCloseTab = currentPath === worktree.path;

  if (
    shouldCloseTab && config.weztermEnabled && isWezterm() &&
    await isWeztermAvailable()
  ) {
    // Close the current tab as the last action (kills the process)
    await closeCurrentTab();
  }
}

export async function run(
  command: string,
  options: RunOptions = {},
): Promise<void> {
  const { worktree } = options;

  const repoInfo = await detectRepo();
  const config = await loadConfig(repoInfo);

  let targetWorktree: WorktreeInfo;

  if (worktree) {
    const worktrees = await getWorktrees();
    const found = worktrees.find((wt) => wt.branch === worktree);
    if (!found) {
      throw new Error(`Worktree for branch ${worktree} not found`);
    }
    targetWorktree = found;
  } else {
    const currentPath = await getCurrentWorktreePath();
    const worktrees = await getWorktrees();
    const found = worktrees.find((wt) => wt.path === currentPath);
    if (!found) {
      throw new Error("Not in a worktree directory");
    }
    targetWorktree = found;
  }

  const env = buildEnvVars({
    worktreeInfo: targetWorktree,
    repoInfo,
    projectName: config.projectName,
  });

  await executeWithEnv(command, env, targetWorktree.path);
}
