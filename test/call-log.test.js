import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { CallLogError, appendCall, monthSpendUsd } from '../server/storage/call-log.js';

// Far from UTC, so that a month counted in UTC gives a wrong sum.
process.env.TZ = 'Asia/Tokyo';
const NOW = new Date(2026, 11, 21, 12);

/** @type {string} */
let root;
/** @type {string} */
let file;
let count = 0;

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'kcalshot-calls-'));
});
after(() => rm(root, { recursive: true, force: true }));
beforeEach(() => {
  file = join(root, String((count += 1)), 'llm-calls.jsonl');
});

/** @param {Partial<import('../server/storage/call-log.js').Call>} fields */
const call = (fields) => ({
  at: NOW.toISOString(),
  origin: /** @type {const} */ ('app'),
  kind: /** @type {const} */ ('photo'),
  prompt_version: 'v1',
  model: 'claude-haiku-5-5',
  tokens_in: 3500,
  tokens_out: 1000,
  cost_usd: 0.001,
  latency_ms: 4200,
  status: 'ok',
  ...fields,
});

test('T3 appends one JSON line per call', async () => {
  const calls = [
    call({}),
    call({ origin: 'eval', kind: 'judge', tokens_in: null, tokens_out: null, status: 'timeout' }),
  ];
  for (const entry of calls) await appendCall(file, entry);
  assert.equal(await readFile(file, 'utf8'), calls.map((entry) => JSON.stringify(entry) + '\n').join(''));
});

test('F5.5 spend is 0 before the first call', async () => {
  assert.equal(await monthSpendUsd(file, NOW), 0);
});

test('F5.5 spend counts app, eval and judge calls of the local calendar month only', async () => {
  await appendCall(file, call({ at: new Date(2026, 10, 30, 23, 59).toISOString(), cost_usd: 1 }));
  await appendCall(file, call({ at: new Date(2025, 11, 21).toISOString(), cost_usd: 1 }));
  await appendCall(file, call({ at: new Date(2026, 11, 1, 0, 0).toISOString(), cost_usd: 3 }));
  await appendCall(file, call({ origin: 'eval', cost_usd: 1.5 }));
  await appendCall(file, call({ origin: 'eval', kind: 'judge', cost_usd: 0.5 }));
  assert.equal(await monthSpendUsd(file, NOW), 5);
});

test('F5.5 a broken log is an error, never $0', async () => {
  await mkdir(join(file, '..'));
  const good = JSON.stringify(call({}));
  const broken = [
    good.slice(0, 40),
    'null',
    JSON.stringify(call({ at: 'yesterday' })),
    JSON.stringify({ ...call({}), at: null }),
    JSON.stringify({ ...call({}), cost_usd: undefined }),
    JSON.stringify({ ...call({}), cost_usd: '0.001' }),
    JSON.stringify(call({ cost_usd: -1 })),
    good.replace('"cost_usd":0.001', '"cost_usd":1e999'),
  ];
  for (const line of broken) {
    await writeFile(file, `${good}\n${line}\n`);
    await assert.rejects(
      monthSpendUsd(file, NOW),
      (error) => {
        assert.ok(error instanceof CallLogError, String(error));
        assert.match(error.message, /llm-calls\.jsonl:2: /);
        return true;
      },
      line,
    );
  }
  await assert.rejects(monthSpendUsd(root, NOW), CallLogError);
});

test('F5.5 property: spend is the exact sum of the month, so the limit is reached on the cent', async () => {
  let seed = 20261221;
  const random = (/** @type {number} */ max) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * max);
  };
  await mkdir(join(file, '..'));
  for (let run = 0; run < 100; run += 1) {
    let expected = 0;
    const lines = Array.from({ length: random(300) }, () => {
      const units = random(200_000);
      const thisMonth = random(4) > 0;
      if (thisMonth) expected += units;
      const at = new Date(2026, thisMonth ? 11 : 10, 1 + random(30), random(24)).toISOString();
      return JSON.stringify(call({ at, cost_usd: units / 1e7 })) + '\n';
    });
    await writeFile(file, lines.join(''));
    assert.equal(await monthSpendUsd(file, NOW), expected / 1e7, `run ${run}:\n${lines.join('')}`);
  }
});
