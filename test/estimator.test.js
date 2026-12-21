import Anthropic from '@anthropic-ai/sdk';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { startFakeClaude } from '../evals/fake-claude.js';
import {
  checkItems,
  createEstimator,
  EstimateError,
  FALLBACK_MODEL,
  SpendLimitError,
} from '../server/core/estimator.js';

const PHOTO = Buffer.from('a prepared photo');
const RICE = { name: 'rice', grams: 100, kcal: 130 };

/** @type {string} */
let root;
/** @type {string} */
let dir;
/** @type {string} */
let logFile;
/** @type {Awaited<ReturnType<typeof startFakeClaude>>} */
let claude;
let count = 0;

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'kcalshot-estimator-'));
  claude = await startFakeClaude();
});
after(async () => {
  await claude.close();
  await rm(root, { recursive: true, force: true });
});
beforeEach(async () => {
  dir = join(root, String((count += 1)));
  await mkdir(dir);
  logFile = join(dir, 'llm-calls.jsonl');
  Object.assign(claude, { reply: { items: [RICE] }, status: 200, stopReason: 'end_turn' });
  claude.requests.length = 0;
});

/** @param {ConstructorParameters<typeof Anthropic>[0]} [options] */
const client = (options) => new Anthropic({ apiKey: 'test', baseURL: claude.url, ...options });
/** @param {Partial<Parameters<typeof createEstimator>[0]>} [options] */
const estimator = (options) => createEstimator({ logFile, client: client(), ...options });
const readCalls = async () =>
  (await readFile(logFile, 'utf8'))
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line));
const spend = (/** @type {number} */ usd) =>
  writeFile(logFile, JSON.stringify({ at: new Date().toISOString(), cost_usd: usd }) + '\n');

test('F2.10 a failed AI call is an EstimateError: one retry after a 5xx or 429, none after another 4xx', async () => {
  for (const [status, attempts] of [
    [529, 2],
    [429, 2],
    [400, 1],
  ]) {
    claude.status = status;
    claude.requests.length = 0;
    await assert.rejects(estimator()(PHOTO), EstimateError);
    assert.equal(claude.requests.length, attempts, String(status));
  }
});

test('F2.10 the retry can succeed; both attempts are logged and counted', async () => {
  let first = true;
  /** @type {typeof fetch} */
  const failOnce = async (...args) => {
    if (!first) return fetch(...args);
    first = false;
    throw new TypeError('connection lost');
  };
  const estimate = await estimator({ client: client({ fetch: failOnce }) })(PHOTO);
  assert.deepEqual(estimate.items, [RICE]);
  assert.equal(estimate.costUsd, 0.00385);
  assert.deepEqual(
    (await readCalls()).map((call) => [call.status, call.cost_usd]),
    [
      ['connection_error', 0.003],
      ['ok', 0.00085],
    ],
  );
});

test('F2.10 a malformed body or a cut-off answer is an EstimateError without a retry', async () => {
  for (const reply of [{ nonsense: 1 }, { items: [{ name: 'rice', grams: '100', kcal: 130 }] }, null]) {
    claude.reply = reply;
    await assert.rejects(estimator()(PHOTO), EstimateError);
  }
  claude.reply = { items: [RICE] };
  for (const stopReason of ['max_tokens', 'refusal']) {
    claude.stopReason = stopReason;
    await assert.rejects(estimator()(PHOTO), EstimateError);
  }
  assert.equal(claude.requests.length, 5);
  assert.ok((await readCalls()).every((call) => call.status === 'malformed'));
});

test('F2.10 the time limit covers silence and a body that never ends, without a retry', async () => {
  for (const startBody of [false, true]) {
    let requests = 0;
    const slow = createServer((_request, response) => {
      requests += 1;
      if (startBody) response.writeHead(200, { 'content-type': 'application/json' }).write('{');
    }).listen(0, '127.0.0.1');
    await once(slow, 'listening');
    const { port } = /** @type {import('node:net').AddressInfo} */ (slow.address());
    try {
      const startedAt = Date.now();
      const slowClient = client({ baseURL: `http://127.0.0.1:${port}` });
      await assert.rejects(estimator({ client: slowClient, timeoutMs: 200 })(PHOTO), EstimateError);
      assert.ok(Date.now() - startedAt < 2000);
      assert.equal(requests, 1);
      const call = (await readCalls()).at(-1);
      assert.deepEqual([call.status, call.cost_usd], ['timeout', 0.003]);
    } finally {
      slow.closeAllConnections();
      slow.close();
    }
  }
});

test('F2.11 line breaks in a name become spaces, other control characters are dropped', async () => {
  claude.reply = { items: [{ ...RICE, name: 'fried\nrice\r\nwith\u2028egg\u0000\u0007\u001b[1m\u0085x\u007f' }] };
  assert.equal((await estimator()(PHOTO)).items[0].name, 'fried rice with egg[1m x');
});

test('F2.12 a name, kcal or grams outside the limits is a malformed body; the limits themselves are accepted', async () => {
  const good = [
    { name: 'x', grams: 1, kcal: 0 },
    { name: 'é'.repeat(100), grams: 5000, kcal: 5000 },
    { name: '🍎'.repeat(100), grams: 1, kcal: 1 },
    { name: '\u0000'.repeat(50) + 'y'.repeat(100), grams: 1, kcal: 1 },
  ];
  claude.reply = { items: good };
  assert.equal((await estimator()(PHOTO)).items.length, good.length);
  for (const bad of [
    { name: '' },
    { name: ' \n\u0000' },
    { name: 'x'.repeat(101) },
    { kcal: -1 },
    { kcal: 5001 },
    { grams: 0 },
    { grams: 0.9 },
    { grams: 5001 },
  ]) {
    claude.reply = { items: [RICE, { ...RICE, ...bad }] };
    await assert.rejects(estimator()(PHOTO), EstimateError, JSON.stringify(bad));
    assert.equal((await readCalls()).at(-1).status, 'malformed');
  }
});

test('F2.11 property: any name comes out clean with its other characters intact, or is out of limits', () => {
  let seed = 20261221;
  const random = (/** @type {number} */ max) => {
    seed = (seed * 48271) % 2147483647;
    return seed % max;
  };
  const alphabet = [
    ...'aB é🍎\u200d"<%',
    '\n',
    '\r',
    '\r\n',
    '\t',
    '\0',
    '\u001b',
    '\u007f',
    '\u0085',
    '\u009f',
    '\u2028',
  ];
  // What must survive: everything except white space and control characters, in the same order.
  const visible = (/** @type {string} */ text) => text.replace(/[\s\p{Cc}]/gu, '');
  for (let run = 0; run < 500; run += 1) {
    const name = Array.from({ length: random(130) }, () => alphabet[random(alphabet.length)]).join('');
    const shown = JSON.stringify(name);
    let cleaned;
    try {
      [{ name: cleaned }] = checkItems([{ ...RICE, name }]);
    } catch {
      assert.ok(visible(name) === '' || [...name].length > 100, `rejected: ${shown}`);
      continue;
    }
    assert.doesNotMatch(cleaned, /[\p{Cc}\u2028\u2029]/u, shown);
    assert.equal(visible(cleaned), visible(name), shown);
    assert.ok(cleaned.length > 0 && [...cleaned].length <= 100, shown);
  }
});

test('F5.3 no food is an empty list, not an error', async () => {
  claude.reply = { items: [] };
  assert.deepEqual((await estimator()(PHOTO)).items, []);
  assert.equal((await readCalls())[0].status, 'ok');
});

test('F5.4 the request holds the fixed prompt and the photo only; the photo is not stored', async () => {
  await estimator()(PHOTO);
  const { body } = claude.requests[0];
  assert.deepEqual(Object.keys(body).sort(), ['max_tokens', 'messages', 'model', 'output_config', 'system']);
  assert.equal(body.system, await readFile('prompts/estimate.md', 'utf8'));
  assert.equal(body.messages.length, 1);
  assert.equal(body.messages[0].role, 'user');
  assert.deepEqual(body.messages[0].content, [
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: PHOTO.toString('base64') } },
    { type: 'text', text: 'Estimate this meal.' },
  ]);
  assert.deepEqual(await readdir(dir), ['llm-calls.jsonl']);
  const [call] = await readCalls();
  assert.deepEqual(Object.keys(call).sort(), [
    'at',
    'cost_usd',
    'kind',
    'latency_ms',
    'model',
    'origin',
    'prompt_version',
    'status',
    'tokens_in',
    'tokens_out',
  ]);
  assert.match(call.prompt_version, /^estimate@[0-9a-f]{8}$/);
});

test('F5.5 estimates stop when the month reaches $5, without an AI call', async () => {
  await spend(5);
  await assert.rejects(estimator()(PHOTO), (error) => error instanceof SpendLimitError && /\$5/.test(error.message));
  assert.equal(claude.requests.length, 0);
  await spend(4.99);
  assert.deepEqual((await estimator()(PHOTO)).items, [RICE]);
});

test('F5.5 estimates stop when the spend is not known', async () => {
  await writeFile(logFile, '{broken\n');
  await assert.rejects(estimator()(PHOTO), SpendLimitError);
  assert.equal(claude.requests.length, 0);
});

test('T5 main and fallback model run with their own settings and prices', async () => {
  const main = await estimator()(PHOTO);
  const fallback = await estimator({ model: FALLBACK_MODEL, origin: 'eval' })(PHOTO);
  const [first, second] = claude.requests.map((request) => request.body);
  assert.deepEqual([first.model, first.max_tokens, first.output_config.effort], ['claude-haiku-5-5', 4000, 'medium']);
  assert.deepEqual(
    [second.model, second.max_tokens, second.output_config.effort, second.thinking],
    ['claude-sonnet-5-5', 1200, 'low', { type: 'between_tools' }],
  );
  assert.deepEqual([main.costUsd, fallback.costUsd], [0.00085, 0.017]);
  assert.deepEqual(
    (await readCalls()).map((call) => [call.origin, call.kind, call.model]),
    [
      ['app', 'photo', 'claude-haiku-5-5'],
      ['eval', 'photo', 'claude-sonnet-5-5'],
    ],
  );
});
