import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { backgroundRunner } from '../src/background.js';
import { tempDir } from './helpers.js';

class FakeChild extends EventEmitter {
  killed = 0;
  kill() {
    this.killed++;
  }
}

test('background jobs: done is called once, and finished jobs are forgotten', () => {
  const child = new FakeChild();
  const runner = backgroundRunner(() => child);
  let done = 0;
  runner.run(['sync'], () => done++);
  assert.equal(runner.size, 1);
  child.emit('error');
  child.emit('exit');
  assert.equal(done, 1);
  assert.equal(runner.size, 0);
});

test('background jobs: stopAll stops jobs still running', () => {
  const children = [new FakeChild(), new FakeChild()];
  const runner = backgroundRunner(() => children.shift() ?? new FakeChild());
  const a = children[0]!;
  const b = children[1]!;
  runner.run(['sync'], () => {});
  runner.run(['sync'], () => {});
  runner.stopAll();
  assert.deepEqual([a.killed, b.killed], [1, 1]);
});

test('background jobs: a job that runs too long is stopped', async () => {
  const child = new FakeChild();
  backgroundRunner(() => child, 10).run(['sync'], () => {});
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(child.killed, 1);
});

test('background jobs: a job that cannot start still reports done', () => {
  let done = 0;
  backgroundRunner(() => {
    throw new Error('spawn failed');
  }).run(['sync'], () => done++);
  assert.equal(done, 1);
});

test('codex-statusline process: closing stdin ends the provider and its running sync', async () => {
  const dir = tempDir();
  const bin = pathToFileURL(join(fileURLToPath(new URL('.', import.meta.url)), '..', 'src', 'bin.js')).href;
  const pidFile = join(dir, 'sync.pid');
  // Launched as how-far: the provider starts its background sync through this same script,
  // which then records its pid and hangs, standing in for a slow scan.
  const wrapper = join(dir, 'how-far.mjs');
  writeFileSync(
    wrapper,
    `if (process.argv[2] === 'sync') { (await import('node:fs')).writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000); }\n` +
      `else await import(${JSON.stringify(bin)});\n`,
  );
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, HOW_FAR_HOME: join(dir, '.how-far') };
  const provider = spawn(process.execPath, [wrapper, 'codex-statusline'], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  let out = '';
  provider.stdout.on('data', (chunk) => (out += chunk));
  provider.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'resources/read', params: { uri: 'ui://how-far/footer' } })}\n`);

  const deadline = Date.now() + 5000;
  while (!existsSync(pidFile) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
  assert.ok(existsSync(pidFile), 'the read started a background sync');
  const syncPid = Number(readFileSync(pidFile, 'utf8'));

  provider.stdin.end();
  const code = await new Promise<number | null>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('the provider did not exit after stdin closed')), 5000);
    provider.on('exit', (c) => (clearTimeout(timer), resolve(c)));
  });
  assert.equal(code, 0);
  assert.equal(JSON.parse(out.trim().split('\n')[0] ?? '{}').id, 1);
  await new Promise((r) => setTimeout(r, 100));
  assert.throws(() => process.kill(syncPid, 0), 'the hanging sync was stopped');
});
