import Anthropic from '@anthropic-ai/sdk';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { startFakeClaude } from '../evals/fake-claude.js';
import { checkAgreement, createDishJudge, loadLabels } from '../evals/judge.js';

/** @type {string} */
let root;
/** @type {string} */
let logFile;
/** @type {Awaited<ReturnType<typeof startFakeClaude>>} */
let claude;
let count = 0;

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'kcalshot-judge-'));
  await mkdir(join(root, 'evals'));
  claude = await startFakeClaude();
});
after(async () => {
  await claude.close();
  await rm(root, { recursive: true, force: true });
});
beforeEach(() => {
  logFile = join(root, String((count += 1)), 'llm-calls.jsonl');
  claude.status = 200;
  claude.requests.length = 0;
});

/** @param {ConstructorParameters<typeof Anthropic>[0]} [options] */
const client = (options) => new Anthropic({ apiKey: 'test', baseURL: claude.url, ...options });
/** @param {string[]} names */
const items = (...names) => names.map((name) => ({ name, grams: 100, kcal: 100 }));
const readCalls = async () =>
  (await readFile(logFile, 'utf8'))
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line));

/** @param {(string | null)[]} labels */
async function writeLabels(labels) {
  const lines = labels.map((label, index) =>
    JSON.stringify({ id: `J-${index + 1}`, main_dishes: ['rice'], items: ['rice'], label }),
  );
  await writeFile(join(root, 'evals/judge-labels.jsonl'), lines.join('\n') + '\n');
}

test('T4 the judge passes only when every main dish is matched, and sends names only', async () => {
  const judge = createDishJudge({ logFile, client: client() });
  claude.reply = {
    dishes: [
      { dish: 'rice', named_by: 'white rice' },
      { dish: 'chicken', named_by: null },
    ],
  };
  const missing = await judge(['rice', 'chicken'], items('white rice'));
  assert.equal(missing.pass, false);
  assert.equal(missing.reason, 'chicken is not named');

  claude.reply = { dishes: [{ dish: 'rice', named_by: 'white rice' }] };
  assert.deepEqual(await judge(['rice'], items('white rice')), { pass: true, reason: '', costUsd: 0.00085 });

  const { body } = claude.requests[0];
  assert.equal(body.model, 'claude-haiku-5-5');
  assert.equal(body.max_tokens, 4000);
  assert.equal(body.output_config.effort, 'medium');
  assert.equal(body.system, await readFile('prompts/judge-dishes.md', 'utf8'));
  assert.deepEqual(JSON.parse(body.messages[0].content), {
    main_dishes: ['rice', 'chicken'],
    item_names: ['white rice'],
  });
});

test('T4 every judge call is logged with its cost', async () => {
  claude.reply = { dishes: [{ dish: 'rice', named_by: 'rice' }] };
  await createDishJudge({ logFile, client: client() })(['rice'], items('rice'));
  const [call, ...rest] = await readCalls();
  assert.equal(rest.length, 0);
  assert.equal(call.origin, 'eval');
  assert.equal(call.kind, 'judge');
  assert.equal(call.model, 'claude-haiku-5-5');
  assert.match(call.prompt_version, /^judge-dishes@[0-9a-f]{8}$/);
  assert.deepEqual([call.tokens_in, call.tokens_out, call.cost_usd, call.status], [3500, 1000, 0.00085, 'ok']);
});

test('T4 an answer that does not cover the dishes is an error, not a verdict', async () => {
  const judge = createDishJudge({ logFile, client: client() });
  for (const reply of [{ dishes: [] }, { dishes: [{ dish: 'rice', named_by: 'soup' }] }, { nonsense: 1 }]) {
    claude.reply = reply;
    await assert.rejects(judge(['rice'], items('rice')), /malformed/);
  }
  assert.deepEqual(
    (await readCalls()).map((call) => call.status),
    ['malformed', 'malformed', 'malformed'],
  );
  assert.equal(claude.requests.length, 3, 'a malformed answer is not retried');
});

test('T4 one retry after a 5xx, none after a 4xx or a timeout; each attempt is logged at the worst-case cost', async () => {
  claude.reply = { dishes: [{ dish: 'rice', named_by: 'rice' }] };
  let first = true;
  /** @type {typeof fetch} */
  const failOnce = async (...args) => {
    if (!first) return fetch(...args);
    first = false;
    return new Response('{}', { status: 529 });
  };
  const verdict = await createDishJudge({ logFile, client: client({ fetch: failOnce }) })(['rice'], items('rice'));
  assert.equal(verdict.pass, true);
  assert.equal(verdict.costUsd.toFixed(5), '0.00385', 'the failed attempt counts too');
  assert.deepEqual(
    (await readCalls()).map((call) => [call.status, call.tokens_in, call.cost_usd]),
    [
      ['http_529', null, 0.003],
      ['ok', 3500, 0.00085],
    ],
  );

  claude.status = 529;
  claude.requests.length = 0;
  await assert.rejects(createDishJudge({ logFile, client: client() })(['rice'], items('rice')));
  assert.equal(claude.requests.length, 2);

  claude.status = 400;
  claude.requests.length = 0;
  await assert.rejects(createDishJudge({ logFile, client: client() })(['rice'], items('rice')));
  assert.equal(claude.requests.length, 1);

  let hung = 0;
  const silent = createServer(() => (hung += 1)).listen(0, '127.0.0.1');
  await once(silent, 'listening');
  const { port } = /** @type {import('node:net').AddressInfo} */ (silent.address());
  try {
    const slow = client({ baseURL: `http://127.0.0.1:${port}` });
    await assert.rejects(createDishJudge({ logFile, client: slow, timeoutMs: 100 })(['rice'], items('rice')));
    assert.equal(hung, 1);
    assert.equal((await readCalls()).at(-1).status, 'timeout');
  } finally {
    silent.closeAllConnections();
    silent.close();
  }
});

test('T4 agreement counts the cases where judge and user agree; a failed call is no agreement', async () => {
  const labels = [...Array.from({ length: 18 }, () => 'pass'), 'fail', 'fail'].map((label, index) => ({
    id: `J-${index + 1}`,
    main_dishes: ['rice'],
    items: ['rice'],
    label,
  }));
  await writeFile(join(root, 'evals/judge-labels.jsonl'), labels.map((entry) => JSON.stringify(entry)).join('\n'));
  let calls = 0;
  const result = await checkAgreement({
    root,
    logFile,
    judge: async () => {
      calls += 1;
      if (calls === 1) throw new Error('timeout');
      return { pass: true, reason: '', costUsd: 0.001 };
    },
  });
  assert.equal(calls, 20);
  assert.equal(result.agreement, 17 / 20);
  assert.equal(result.passed, false);
  assert.deepEqual(result.disagreed, [
    { id: 'J-1', reason: 'judge call failed: timeout' },
    { id: 'J-19', reason: 'user: fail, judge: pass' },
    { id: 'J-20', reason: 'user: fail, judge: pass' },
  ]);
});

test('T4 agreement needs at least 20 cases, each with a pass or fail label', async () => {
  await writeLabels(Array.from({ length: 19 }, () => 'pass'));
  await assert.rejects(loadLabels(root), /19 cases, at least 20/);
  await writeLabels([...Array.from({ length: 19 }, () => 'pass'), null]);
  await assert.rejects(loadLabels(root), /no label from the user: J-20/);
  await writeFile(join(root, 'evals/judge-labels.jsonl'), '{"id":"J-1"}\n');
  await assert.rejects(loadLabels(root), /judge-labels\.jsonl:1/);
});

test('T4 the agreement run does not start if it would leave less than $1 of the month', async () => {
  await writeLabels(Array.from({ length: 20 }, () => 'pass'));
  await mkdir(dirname(logFile), { recursive: true });
  const spend = (/** @type {number} */ usd) =>
    writeFile(logFile, JSON.stringify({ at: new Date().toISOString(), cost_usd: usd }) + '\n');
  const judge = async () => ({ pass: true, reason: '', costUsd: 0 });
  await spend(3.95); // 20 calls cost at most $0.06
  await assert.rejects(checkAgreement({ root, logFile, judge }), /less than \$1/);
  await spend(3.94);
  assert.equal((await checkAgreement({ root, logFile, judge })).passed, true);
});

test('T4 the judge CLI names a wrong argument and prints no stack', async () => {
  const child = spawn(process.execPath, ['evals/judge.js', '--what']);
  let output = '';
  child.stderr.on('data', (chunk) => (output += chunk));
  const [code] = await once(child, 'close');
  assert.equal(code, 2, output);
  assert.match(output, /^Usage: node .*evals\/judge\.js/m);
  assert.doesNotMatch(output, /\n\s+at /);
});
