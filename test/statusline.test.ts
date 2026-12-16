import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { setup, withUsage } from './cli-helpers.js';

const stdin = (sessionId: string): string => JSON.stringify({ session_id: sessionId, transcript_path: '/x.jsonl', cwd: '/secret' });

test('shows this session and all time', async () => {
  const { home, exec } = setup();
  withUsage(home);
  const { code, out } = await exec(['statusline'], { readStdin: () => stdin('today-session') });
  assert.equal(code, 0);
  assert.equal(out, '🚀 This session 384k km · All time 1.9M km · ✨ just passed the James Webb Space Telescope\n');
});

test('once the summary has been seen, the status line shows where you are', async () => {
  const { home, exec } = setup();
  withUsage(home);
  await exec([]);
  const { out } = await exec(['statusline'], { readStdin: () => stdin('today-session') });
  assert.equal(out, '🚀 This session 384k km · All time 1.9M km · 5.1× the distance to the Moon\n');
});

test('without session details it shows all time only', async () => {
  const { home, exec } = setup();
  withUsage(home);
  assert.equal((await exec(['statusline'])).out, '🚀 All time 1.9M km · ✨ just passed the James Webb Space Telescope\n');
});

test('an unknown session shows 0 km', async () => {
  const { home, exec } = setup();
  withUsage(home);
  assert.match((await exec(['statusline'], { readStdin: () => stdin('nope') })).out, /This session 0 km/);
});

test('a combined status line runs the original first with the same input', async () => {
  const { home, exec } = setup();
  withUsage(home);
  mkdirSync(join(home, '.how-far'), { recursive: true });
  writeFileSync(join(home, '.how-far', 'config.json'), JSON.stringify({ wrappedStatusLine: { type: 'command', command: 'their-status' } }));
  const calls: [string, string][] = [];
  const { out } = await exec(['statusline'], {
    readStdin: () => stdin('today-session'),
    exec: (command, input) => {
      calls.push([command, input]);
      return 'their line\n';
    },
  });
  assert.deepEqual(calls, [['their-status', stdin('today-session')]]);
  assert.match(out, /^their line\n🚀 This session 384k km/);
});

test('a failing original status line still shows ours', async () => {
  const { home, exec } = setup();
  withUsage(home);
  mkdirSync(join(home, '.how-far'), { recursive: true });
  writeFileSync(join(home, '.how-far', 'config.json'), JSON.stringify({ wrappedStatusLine: { command: 'boom' } }));
  const { code, out } = await exec(['statusline'], {
    exec: () => {
      throw new Error('boom');
    },
  });
  assert.equal(code, 0);
  assert.match(out, /^🚀 All time/);
});

test('a problem never breaks the status line', async () => {
  const { home, exec } = setup();
  mkdirSync(join(home, '.how-far'), { recursive: true });
  writeFileSync(join(home, '.how-far', 'history.json'), 'broken');
  const { code, out } = await exec(['statusline']);
  assert.equal(code, 0);
  assert.match(out, /run `how-far` in a terminal/);
});
