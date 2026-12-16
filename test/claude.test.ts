import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { claudeLine as claudeEvent, readClaude } from '../src/readers/claude.js';
import { claudeLine, tempDir, writeJsonl } from './helpers.js';

test('reads token parts and keeps only numbers, timestamp and session', () => {
  const dir = tempDir();
  writeJsonl(join(dir, 'proj', 's.jsonl'), [claudeLine({ usage: { in: 1, out: 2, cw: 3, cr: 4 } })]);
  const events = readClaude([dir]).events;
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], {
    provider: 'claude',
    time: Date.parse('2026-12-16T10:00:00.000Z'),
    sessionId: 'session-1',
    parts: { in: 1, out: 2, cw: 3, cr: 4 },
  });
  assert.doesNotMatch(JSON.stringify(events), /secret|private/);
});

test('counts a response logged once per content block only once', () => {
  const dir = tempDir();
  const line = claudeLine({ usage: { out: 50 } });
  writeJsonl(join(dir, 'p', 'a.jsonl'), [line, line, line]);
  assert.equal(readClaude([dir]).events.length, 1);
});

test('keeps the largest usage among duplicates', () => {
  const dir = tempDir();
  writeJsonl(join(dir, 'p', 'a.jsonl'), [claudeLine({ usage: { out: 5 } }), claudeLine({ usage: { out: 80 } })]);
  writeJsonl(join(dir, 'p', 'b.jsonl'), [claudeLine({ usage: { out: 20 } })]);
  const events = readClaude([dir]).events;
  assert.equal(events.length, 1);
  assert.equal(events[0]?.parts.out, 80);
});

test('same message id with a different request id counts separately', () => {
  const dir = tempDir();
  writeJsonl(join(dir, 'p', 'a.jsonl'), [claudeLine({ requestId: 'r1' }), claudeLine({ requestId: 'r2' })]);
  assert.equal(readClaude([dir]).events.length, 2);
});

test('lines without a message id are all counted', () => {
  const dir = tempDir();
  writeJsonl(join(dir, 'p', 'a.jsonl'), [claudeLine({ id: null }), claudeLine({ id: null })]);
  assert.equal(readClaude([dir]).events.length, 2);
});

test('includes subagent logs, which carry the parent session id', () => {
  const dir = tempDir();
  writeJsonl(join(dir, 'p', 'parent.jsonl'), [claudeLine({ id: 'm1' })]);
  writeJsonl(join(dir, 'p', 'parent', 'subagents', 'agent-x.jsonl'), [claudeLine({ id: 'm2', isSidechain: true })]);
  const events = readClaude([dir]).events;
  assert.equal(events.length, 2);
  assert.ok(events.every((e) => e.sessionId === 'session-1'));
});

test('skips malformed lines, non-assistant lines and zero usage', () => {
  const dir = tempDir();
  writeJsonl(join(dir, 'p', 'a.jsonl'), [
    '{"usage": not json',
    claudeLine({ type: 'user', id: 'u' }),
    claudeLine({ id: 'zero', usage: {} }),
    claudeLine({ id: 'ok' }),
  ]);
  assert.equal(readClaude([dir]).events.length, 1);
});

test('ignores negative, fractional or non-numeric counts', () => {
  const line = claudeLine({});
  (line.message as { usage: Record<string, unknown> }).usage = {
    input_tokens: -5,
    output_tokens: 7.9,
    cache_creation_input_tokens: '9',
    cache_read_input_tokens: null,
  };
  assert.deepEqual(claudeEvent(line)?.parts, { in: 0, out: 7, cw: 0, cr: 0 });
});

test('a missing folder yields no events', () => {
  assert.deepEqual(readClaude([join(tempDir(), 'missing')]).events, []);
});
