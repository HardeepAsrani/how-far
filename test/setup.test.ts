import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { addHook, isOurCommand, removeHooks } from '../src/setup.js';
import { setup } from './cli-helpers.js';

const claudeFile = (home: string): string => join(home, '.claude', 'settings.json');
const codexFile = (home: string): string => join(home, '.codex', 'hooks.json');
const readJson = (file: string): Record<string, any> => JSON.parse(readFileSync(file, 'utf8'));

function writeJson(file: string, data: unknown): void {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, JSON.stringify(data));
}

const EXISTING_HOOKS = {
  SessionEnd: [{ hooks: [{ type: 'command', command: 'their-hook' }] }],
  Stop: [{ matcher: 'x', hooks: [{ type: 'command', command: 'their-stop', timeout: 5 }] }],
};

test('adds the status line and hooks, keeping other settings', async () => {
  const { home, exec } = setup();
  writeJson(claudeFile(home), { model: 'opus', hooks: EXISTING_HOOKS });
  writeJson(codexFile(home), { hooks: { SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: 'x' }] }] } });

  const { code, out } = await exec(['setup', '--yes']);
  assert.equal(code, 0, out);
  assert.match(out, /codex mcp add how-far -- how-far codex-statusline/, 'explains the Codex status line');
  assert.equal((await exec(['setup', '--yes'])).out.includes('codex mcp add how-far'), true, 'also when nothing changes');
  const claude = readJson(claudeFile(home));
  assert.equal(claude.model, 'opus');
  assert.deepEqual(claude.statusLine, { type: 'command', command: 'how-far statusline' });
  assert.deepEqual(claude.hooks.Stop, EXISTING_HOOKS.Stop);
  assert.deepEqual(claude.hooks.SessionEnd, [...EXISTING_HOOKS.SessionEnd, { hooks: [{ type: 'command', command: 'how-far sync --quiet' }] }]);

  const codex = readJson(codexFile(home));
  assert.equal(codex.hooks.SessionStart.length, 1);
  assert.deepEqual(codex.hooks.Stop, [{ hooks: [{ type: 'command', command: 'how-far sync --quiet', timeout: 30 }] }]);

  assert.equal(readdirSync(join(home, '.claude')).filter((f) => f.startsWith('settings.json.how-far-backup-')).length, 1);
});

test('running setup again changes nothing', async () => {
  const { home, exec } = setup();
  writeJson(claudeFile(home), {});
  await exec(['setup', '--yes']);
  const before = readFileSync(claudeFile(home), 'utf8');
  const again = await exec(['setup', '--yes']);
  assert.match(again.out, /Nothing to change/);
  assert.equal(readFileSync(claudeFile(home), 'utf8'), before);
});

test('an existing status line is combined by default and restored on remove', async () => {
  const { home, exec } = setup();
  const theirs = { type: 'command', command: 'npx ccusage statusline', padding: 2 };
  writeJson(claudeFile(home), { statusLine: theirs });
  await exec(['setup', '--yes']);
  assert.deepEqual(readJson(claudeFile(home)).statusLine, { type: 'command', command: 'how-far statusline', padding: 2 });
  assert.deepEqual(readJson(join(home, '.how-far', 'config.json')).wrappedStatusLine, theirs);

  const removed = await exec(['setup', '--remove']);
  assert.equal(removed.code, 0);
  const after = readJson(claudeFile(home));
  assert.deepEqual(after.statusLine, theirs);
  assert.equal(after.hooks, undefined);
  assert.equal(readJson(join(home, '.how-far', 'config.json')).wrappedStatusLine, undefined);
});

test('interactive: replace and skip are honoured, and declining changes nothing', async () => {
  const theirs = { type: 'command', command: 'their-status' };
  for (const [answers, expected] of [
    [['r', 'y'], 'how-far statusline'],
    [['s', 'y'], 'their-status'],
    [['c', 'n'], 'their-status'],
  ] as const) {
    const { home, exec } = setup();
    writeJson(claudeFile(home), { statusLine: theirs });
    const queue = [...answers];
    await exec(['setup'], { interactive: true, ask: async () => queue.shift() ?? '' });
    assert.equal(readJson(claudeFile(home)).statusLine.command, expected, answers.join(','));
  }
});

test('without a terminal, setup refuses unless --yes is given', async () => {
  const { home, exec } = setup();
  writeJson(claudeFile(home), {});
  const result = await exec(['setup']);
  assert.equal(result.code, 1);
  assert.deepEqual(readJson(claudeFile(home)), {});
});

test('a damaged settings file is left untouched', async () => {
  const { home, exec } = setup();
  mkdirSync(join(home, '.claude'), { recursive: true });
  writeFileSync(claudeFile(home), '{ broken');
  const result = await exec(['setup', '--yes']);
  assert.match(result.err, /not valid JSON/);
  assert.equal(readFileSync(claudeFile(home), 'utf8'), '{ broken');
});

test('tools that are not installed are skipped', async () => {
  const { home, exec } = setup();
  const result = await exec(['setup', '--yes']);
  assert.match(result.out, /Nothing to change/);
  assert.equal(existsSync(claudeFile(home)), false);
  assert.equal(existsSync(codexFile(home)), false);
});

test('setup asks for a global install when how-far is not on PATH', async () => {
  const { home, exec } = setup();
  writeJson(claudeFile(home), {});
  const result = await exec(['setup', '--yes'], { onPath: false });
  assert.equal(result.code, 1);
  assert.match(result.err, /npm install -g @hardeepasrani\/how-far/);
  const dev = await exec(['setup', '--yes', '--command', 'node /dev/bin.js'], { onPath: false });
  assert.equal(dev.code, 0);
  assert.equal(readJson(claudeFile(home)).statusLine.command, 'node /dev/bin.js statusline');
});

test('remove finds commands installed with a custom path', async () => {
  const { home, exec } = setup();
  writeJson(claudeFile(home), { hooks: EXISTING_HOOKS });
  await exec(['setup', '--yes', '--command', 'node /dev/bin.js']);
  await exec(['setup', '--remove']);
  const after = readJson(claudeFile(home));
  assert.deepEqual(after.hooks, EXISTING_HOOKS);
  assert.equal(after.statusLine, undefined);
});

test('recognising our commands', () => {
  assert.ok(isOurCommand('how-far statusline'));
  assert.ok(isOurCommand('/usr/local/bin/how-far sync --quiet'));
  assert.ok(isOurCommand('npx -y how-far statusline'));
  assert.ok(!isOurCommand('npx ccusage statusline'));
  assert.ok(!isOurCommand('echo how-far-ish sync'));
  assert.ok(isOurCommand('node /x/bin.js sync --quiet', ['node /x/bin.js sync --quiet']));
});

test('removing hooks drops only ours and cleans up empty groups', () => {
  const settings: Record<string, unknown> = { hooks: structuredClone(EXISTING_HOOKS) };
  addHook(settings, 'SessionEnd', 'how-far sync --quiet');
  addHook(settings, 'PreCompact', 'how-far sync --quiet');
  assert.equal(removeHooks(settings), 2);
  assert.deepEqual(settings.hooks, EXISTING_HOOKS);
});

test('review: a failed remove keeps what it needs to restore the original status line later', async () => {
  const { home, exec } = setup();
  const theirs = { type: 'command', command: 'their-status' };
  writeJson(claudeFile(home), { statusLine: theirs });
  await exec(['setup', '--yes']);
  const good = readFileSync(claudeFile(home), 'utf8');
  writeFileSync(claudeFile(home), '{ broken');
  const failed = await exec(['setup', '--remove']);
  assert.equal(failed.code, 1);
  writeFileSync(claudeFile(home), good);
  assert.equal((await exec(['setup', '--remove'])).code, 0);
  assert.deepEqual(readJson(claudeFile(home)).statusLine, theirs);
});

test('review: settings changed while setup waits are not overwritten', async () => {
  const { home, exec } = setup();
  writeJson(claudeFile(home), { model: 'opus' });
  const result = await exec(['setup'], {
    interactive: true,
    ask: async () => {
      writeJson(claudeFile(home), { model: 'sonnet' });
      return 'y';
    },
  });
  assert.equal(result.code, 1);
  assert.match(result.err, /changed while setup was running/);
  assert.deepEqual(readJson(claudeFile(home)), { model: 'sonnet' });
});

test('review: replacing a status line drops an earlier combination', async () => {
  const { home, exec } = setup();
  writeJson(claudeFile(home), { statusLine: { type: 'command', command: 'command-a' } });
  await exec(['setup', '--yes']);
  const settings = readJson(claudeFile(home));
  settings.statusLine = { type: 'command', command: 'command-b' };
  writeJson(claudeFile(home), settings);
  const queue = ['r', 'y'];
  await exec(['setup'], { interactive: true, ask: async () => queue.shift() ?? '' });
  assert.equal(readJson(claudeFile(home)).statusLine.command, 'how-far statusline');
  assert.equal(readJson(join(home, '.how-far', 'config.json')).wrappedStatusLine, undefined);
});
