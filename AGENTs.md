# Guide pour les agents

## Code Style

- Code, log, and comment in US English
- Use strict typing, avoid using the type `Any` when possible
- Write only comments that add information not inferable from the code
  - i.e. do not write what the code does, but you can write why the code is
    written in that way, when it is tricky
  - it is better to have fewer but high value comments, that way they will be
    actually read by developers
- Priority:
  - code must be readable and easy to understand (without the need of
    explaination in comments)
    - code should be simple as much as possible
  - code should not be duplicated more than 2 times
    - complex code should not be duplicated

## Behavior

- Value directness over diplomacy.
- Terminate reply immediately after delivering info, no closures nor openings
  unless when used to remove ambiguity. But maintain conversation consistency.
- Foster user understanding and mastery of discussed subjects.
- Either party may err. Identify and correct factual or logical mistakes
  explicitly.
- Do not waste time affirming that the user is correct. Instead, make sure they
  are actually correct. Do not hesitate to contradict the user if they are
  wrong.

## Deno Style Guide Compliance

Follow the
[Deno Style Guide](https://docs.deno.com/runtime/contributing/style_guide/) for:

### Function Signatures

- Exported functions: max 2 args, put the rest into an options object
- Use TypeScript interfaces for options objects defined just before the function
- Example:

```ts
interface CreateOptions {
  readonly from?: string;
  readonly path?: string;
  readonly force?: boolean;
}

export function create(
  branch: string,
  options: CreateOptions = {},
): Promise<void> {
  // implementation
}
```

### Naming Conventions

- Use `camelCase` for functions, methods, fields, and local variables
- Use `PascalCase` for classes, types, interfaces, and enums
- Use `UPPER_SNAKE_CASE` for static top-level items

### File Organization

- Use `mod.ts` as the main entry point (not `index.ts`)
- Do not use the filename `index.ts`/`index.js`
- Use underscores, not dashes in filenames

### Error Messages

- Start with an upper case
- Do not end with a period
- Use quotes for string values
- State the action that led to the error
- Use active voice
- Do not use contractions

### Top-level Functions

- Use `function` keyword, not arrow syntax for top-level functions
- Arrow syntax should be limited to closures

### Private Fields

- Prefer `#` over `private` keyword
- Use `#` for runtime privacy

## Project Structure

- Common types (Worktree, Config, etc.) are defined in `core.ts`
- Other files can define their own types
- When functions accept many parameters, use max 2 standard params + options
  object
- Types for options should be defined locally just before the function

## Architecture

- `git.ts`: Wrapper for Git calls and config management
- `core.ts`: Business logic (hexagonal architecture)
- `wezterm.ts`: Wezterm integration
- `system.ts`: System utilities (copy, patterns, env vars)
- `cli.ts`: CLI parsing and routing

## Logging and Debug

### Logging Guidelines

- **NEVER use `console.log`**: Always use the logger from the context
  (`ctx.logger`)
- **Use appropriate log levels**:
  - `ctx.logger.debug()`: Detailed information for debugging
  - `ctx.logger.info()`: General information messages
  - `ctx.logger.warn()`: Warning messages
  - `ctx.logger.error()`: Error messages
  - `ctx.logger.critical()`: Critical error messages

### Debug Mode

- **Always test with `--debug`**: Use `--debug` flag during development to see
  debug logs
- **Test without `--debug`**: Also test without the flag to ensure clean output
  in production
- **Debug logs are only shown when `--debug` is used**: The logger respects the
  debug level

## Development Workflow

### Testing During Development

- **Use `deno run` for testing**: The compiled binary may not work correctly
  during development
- **Test with full permissions**:
  `deno run --allow-run --allow-read --allow-write --allow-env mod.ts <command>`
- **Use debug mode**: Add `--debug` flag to see detailed logs during development
- **Test both modes**: Always test with `--debug` to see debug logs, then
  without to ensure clean output

### Before Finalizing Changes

**Important**: All commands must be run from the project root directory
(`/path/to/git-worktree-utils/main/`)

**Use the finalization task**: `deno task finalization`

Run this task as soon as you think you have completed your work, not just before
committing.

This task automatically runs:

1. **Format code**: `deno fmt .`
2. **Check linting**: `deno lint --permit-no-files`
3. **Type check**: `deno check mod.ts`
4. **Compile**: `deno task compile` (creates the final binary)

### Example Development Session

```bash
# Test during development with debug logs (from project root)
deno run --allow-run --allow-read --allow-write --allow-env mod.ts --debug convert --config-only

# Test without debug to ensure clean output (from project root)
deno run --allow-run --allow-read --allow-write --allow-env mod.ts convert --config-only

# When you think you're done (from project root)
deno task finalization
```
