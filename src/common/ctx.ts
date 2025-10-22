// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

import { getLogger, Logger } from "@std/log";
import type { RepoInfo } from "./git.ts";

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
