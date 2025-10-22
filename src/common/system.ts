// Copyright 2024 git-worktree-utils authors. All rights reserved. MIT license.

// Use this instead of console.log when output must be printed as-is
// (e.g., for shell parsing, JSON output, or user-facing help text)
export function printRaw(message: string): void {
  console.log(message);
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
