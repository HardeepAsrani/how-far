#!/usr/bin/env node
import { execSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline';
import { createInterface as createPrompt } from 'node:readline/promises';

const MIN_NODE: readonly [number, number] = [22, 15];
/** A status line or hook must never hang Claude Code. */
const WRAPPED_TIMEOUT_MS = 5000;

function nodeIsSupported(): boolean {
  const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
  return major > MIN_NODE[0] || (major === MIN_NODE[0] && minor >= MIN_NODE[1]);
}

function version(): string {
  try {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version?: string };
    return pkg.version ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

function onPath(name: string): boolean {
  const names = process.platform === 'win32' ? [`${name}.cmd`, `${name}.exe`, name] : [name];
  return (process.env.PATH ?? '').split(delimiter).some((dir) => dir && names.some((n) => existsSync(join(dir, n))));
}

function readStdin(): string {
  if (process.stdin.isTTY) return '';
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

/** Opens a URL with the platform's default handler, without a shell. */
function openUrl(url: string): void {
  const [command, args] =
    process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] : ['xdg-open', [url]];
  try {
    spawn(command as string, args as string[], { stdio: 'ignore', detached: true }).unref();
  } catch {
    // The URL was printed; the user can open it by hand.
  }
}

async function ask(question: string): Promise<string> {
  const rl = createPrompt({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

if (!nodeIsSupported()) {
  process.stderr.write(`how-far needs Node.js ${MIN_NODE.join('.')} or newer (you have ${process.versions.node}).\n`);
  process.exitCode = 1;
} else {
  // Loaded only after the version check: older Node versions lack the zstd support it imports.
  const { run } = await import('./cli.js');
  const { backgroundRunner } = await import('./background.js');
  const background = backgroundRunner((args) => spawn(process.execPath, [process.argv[1] ?? '', ...args], { stdio: 'ignore' }));
  process.exitCode = await run({
    argv: process.argv.slice(2),
    env: process.env,
    home: homedir(),
    now: new Date(),
    color: process.stdout.isTTY === true,
    width: process.stdout.columns || 80,
    version: version(),
    interactive: process.stdin.isTTY === true && process.stdout.isTTY === true,
    onPath: onPath('how-far'),
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
    readStdin,
    openUrl,
    exec: (command, input) => execSync(command, { input, encoding: 'utf8', timeout: WRAPPED_TIMEOUT_MS, stdio: ['pipe', 'pipe', 'ignore'] }),
    ask,
    lines: () => createInterface({ input: process.stdin, crlfDelay: Infinity }),
    background: (args, done) => background.run(args, done),
  });
  // The Codex status line has ended (Codex closed stdin): don't leave a sync running behind it.
  background.stopAll();
}
