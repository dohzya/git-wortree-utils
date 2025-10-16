// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { getLogger, Logger } from "@std/log";
import type { RepoInfo } from "./git.ts";
import type { Config } from "./core.ts";

export interface Ctx {
  readonly pwd: string;
  readonly createdAt: Date;
  readonly logger: Logger;
  readonly command?: string;
  readonly options?: Record<string, unknown>;
}

export interface WithRepoInfo {
  readonly repoInfo: RepoInfo;
}

export interface WithConfig {
  readonly config: Config;
}

export interface WithWorktreeInfo {
  readonly worktreeInfo: {
    readonly path: string;
    readonly branch: string;
    readonly isMain: boolean;
  };
}

export interface WithProjectName {
  readonly projectName: string;
}

export interface WithTimeout {
  readonly timeout?: number;
}

export interface WithData {
  readonly data?: Record<string, unknown>;
}

export function createContext(
  pwd: string,
  options: {
    readonly command?: string;
    readonly options?: Record<string, unknown>;
  } = {},
): Ctx {
  const logger = getLogger();

  return {
    pwd,
    createdAt: new Date(),
    logger,
    command: options.command,
    options: options.options,
  };
}

export function withRepoInfo<T extends Ctx>(
  ctx: T,
  repoInfo: RepoInfo,
): T & WithRepoInfo {
  return {
    ...ctx,
    repoInfo,
  };
}

export function withConfig<T extends Ctx>(
  ctx: T,
  config: Config,
): T & WithConfig {
  return {
    ...ctx,
    config,
  };
}

export function withWorktreeInfo<T extends Ctx>(
  ctx: T,
  worktreeInfo: { path: string; branch: string; isMain: boolean },
): T & WithWorktreeInfo {
  return {
    ...ctx,
    worktreeInfo,
  };
}

export function withProjectName<T extends Ctx>(
  ctx: T,
  projectName: string,
): T & WithProjectName {
  return {
    ...ctx,
    projectName,
  };
}

export function withTimeout<T extends Ctx>(
  ctx: T,
  timeout: number,
): T & WithTimeout {
  return {
    ...ctx,
    timeout,
  };
}

export function withData<T extends Ctx>(
  ctx: T,
  data: Record<string, unknown>,
): T & WithData {
  return {
    ...ctx,
    data,
  };
}

export function withLogLevel<T extends Ctx>(ctx: T, _level: string): T {
  // The logger level is managed globally by the Deno logging system
  // This function is kept for compatibility but doesn't need to do anything
  return ctx;
}
