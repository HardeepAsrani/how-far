import { join } from 'node:path';
import { run, type RunOptions } from '../src/cli.js';
import { claudeLine, codexMeta, codexRecord, tempDir, writeJsonl } from './helpers.js';

export interface Result {
  code: number;
  out: string;
  err: string;
}

export function setup(): { home: string; exec(argv: string[], extra?: Partial<RunOptions>): Promise<Result> } {
  const home = tempDir();
  return {
    home,
    async exec(argv, extra = {}) {
      let out = '';
      let err = '';
      const code = await run({
        argv,
        env: {},
        home,
        now: new Date('2026-12-16T12:00:00Z'),
        timeZone: 'UTC',
        color: false,
        width: 80,
        version: '0.0.0-test',
        interactive: false,
        onPath: true,
        stdout: (t) => (out += t),
        stderr: (t) => (err += t),
        readStdin: () => '',
        exec: () => '',
        openUrl: () => {},
        ask: async () => '',
        lines: async function* () {},
        background: (_args, done) => done(),
        ...extra,
      });
      return { code, out, err };
    },
  };
}

export function withUsage(home: string): void {
  writeJsonl(join(home, '.claude', 'projects', 'p', 's.jsonl'), [
    claudeLine({ id: 'a', sessionId: 'today-session', timestamp: '2026-12-16T10:00:00Z', usage: { out: 384_400 } }),
    claudeLine({ id: 'b', sessionId: 'old-session', timestamp: '2026-12-01T10:00:00Z', usage: { out: 1_000_000 } }),
  ]);
  writeJsonl(join(home, '.codex', 'sessions', '2026', '12', '15', 'r.jsonl'), [
    codexMeta('s1'),
    codexRecord('r1', { input: 0, output: 600_000 }, '2026-12-15T10:00:00Z'),
  ]);
}
