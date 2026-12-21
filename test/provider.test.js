import Anthropic from '@anthropic-ai/sdk';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { startFakeClaude } from '../evals/fake-claude.js';
import { createEvalEstimate } from '../evals/provider.js';
import { runEvals } from '../evals/run.js';

const PHOTO = 'evals/photos/a.jpg';
/** @type {string} */
let root;
/** @type {string} */
let logFile;
/** @type {Awaited<ReturnType<typeof startFakeClaude>>} */
let claude;

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'kcalshot-provider-'));
  logFile = join(root, 'llm-calls.jsonl');
  claude = await startFakeClaude();
  await mkdir(join(root, 'evals/photos'), { recursive: true });
  const photo = sharp({ create: { width: 2000, height: 1000, channels: 3, background: 'red' } });
  await writeFile(join(root, PHOTO), await photo.png().toBuffer());
  const entry = { id: '1', input: { photo: PHOTO }, expected: { items: [] } };
  await writeFile(join(root, 'evals/E4.jsonl'), JSON.stringify(entry) + '\n');
});
after(async () => {
  await claude.close();
  await rm(root, { recursive: true, force: true });
});

const createEstimate = () =>
  createEvalEstimate({ logFile, client: new Anthropic({ apiKey: 'test', baseURL: claude.url }) });

test('T5 an eval estimate goes through ImagePrep and the Estimator and is logged as eval', async () => {
  const items = [{ name: 'rice', grams: 100, kcal: 130 }];
  claude.reply = { items };
  const estimate = await createEstimate()(join(root, PHOTO));
  assert.deepEqual(estimate.items, items);
  // The model that answered, so that a fake can never be reported as the real one.
  assert.equal(estimate.model, 'fake');
  assert.equal(estimate.costUsd, 0.00085);
  assert.ok(estimate.latencyMs >= 0);
  const { data } = claude.requests[0].body.messages[0].content[0].source;
  const sent = await sharp(Buffer.from(data, 'base64')).metadata();
  assert.deepEqual([sent.format, sent.width, sent.height], ['jpeg', 1568, 784]);
  assert.equal(JSON.parse(await readFile(logFile, 'utf8')).origin, 'eval');
});

test('T5 a real eval run does not start if it would leave less than $1 of the month', async () => {
  const spend = (/** @type {number} */ usd) =>
    writeFile(logFile, JSON.stringify({ at: new Date().toISOString(), cost_usd: usd }) + '\n');
  let calls = 0;
  const run = () =>
    runEvals({
      root,
      ids: ['E4'],
      model: 'real',
      logFile,
      maxPhotoCostUsd: 0.02,
      estimate: async () => {
        calls += 1;
        return { model: 'm', items: [], costUsd: 0, latencyMs: 1 };
      },
    });
  await spend(3.99);
  await assert.rejects(run, /less than \$1/);
  assert.equal(calls, 0);
  await spend(3.98);
  assert.equal((await run()).passed, true);
  assert.equal(calls, 1);
});
