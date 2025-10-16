// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { getLogger, Logger } from "@std/log";
import type { RepoInfo } from "./git.ts";
import type { Config } from "./core.ts";

export interface Ctx {
  readonly pwd: string;
  readonly createdAt: Date;
  readonly logger: ContextLogger;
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

export class ContextLogger {
  private readonly logger: Logger;
  private readonly level: string;

  constructor(logger: Logger, level: string = "INFO") {
    this.logger = logger;
    this.level = level;
  }

  debug(message: string, ...args: unknown[]): void {
    if (this.level === "DEBUG") {
      this.logger.debug(message, ...args);
    }
  }

  info(message: string, ...args: unknown[]): void {
    if (["DEBUG", "INFO"].includes(this.level)) {
      this.logger.info(message, ...args);
    }
  }

  warn(message: string, ...args: unknown[]): void {
    if (["DEBUG", "INFO", "WARNING"].includes(this.level)) {
      this.logger.warn(message, ...args);
    }
  }

  error(message: string, ...args: unknown[]): void {
    this.logger.error(message, ...args);
  }

  critical(message: string, ...args: unknown[]): void {
    this.logger.critical(message, ...args);
  }

  withLevel(level: string): ContextLogger {
    return new ContextLogger(this.logger, level);
  }
}

export function createContext(
  pwd: string,
  options: {
    readonly command?: string;
    readonly options?: Record<string, unknown>;
    readonly logLevel?: string;
  } = {},
): Ctx {
  const logger = new ContextLogger(getLogger(), options.logLevel || "INFO");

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

export function withLogLevel<T extends Ctx>(ctx: T, level: string): T {
  return {
    ...ctx,
    logger: ctx.logger.withLevel(level),
  };
}
