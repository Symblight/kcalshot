import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as z from 'zod';
import { MONTH_LIMIT_USD } from '../server/core/estimator.js';
import { callModel, MODELS, roundUsd } from '../server/core/model-call.js';
import { monthSpendUsd } from '../server/storage/call-log.js';

/**
 * @typedef {import('./run.js').JudgeFn} JudgeFn
 * @typedef {{ id: string, main_dishes: string[], items: string[], label: 'pass' | 'fail' }} LabelledCase
 * @typedef {{ total: number, agreement: number, passed: boolean, disagreed: { id: string, reason: string }[], costUsd: number }} Agreement
 */

const ROOT = join(import.meta.dirname, '..');
const MODEL = 'claude-haiku-5-5';
/** Highest price of one judge call. */
export const MAX_JUDGE_COST_USD = MODELS[MODEL].maxCostUsd;
/** An eval run must leave this much of the month for the app. */
const APP_RESERVE_USD = 1;
const MIN_CASES = 20;
const MIN_AGREEMENT = 0.9;
const CONCURRENCY = 4;
const USAGE = 'Usage: node --env-file-if-exists=.env evals/judge.js [--model fake|real]';

const Answer = z.object({ dishes: z.array(z.object({ dish: z.string(), named_by: z.string().nullable() })) });

/** Expected stop: the message is enough, no stack. */
export class SetupError extends Error {}

/**
 * E2 judge: does the estimate name every main dish?
 * @param {{ logFile: string, client?: Anthropic, timeoutMs?: number }} options
 * @returns {JudgeFn}
 */
export function createDishJudge({ logFile, client = new Anthropic(), timeoutMs = 30_000 }) {
  return async (mainDishes, items) => {
    const names = items.map((item) => item.name);
    const { result, costUsd } = await callModel({
      client,
      logFile,
      origin: 'eval',
      kind: 'judge',
      model: MODEL,
      promptName: 'judge-dishes',
      content: JSON.stringify({ main_dishes: mainDishes, item_names: names }),
      format: zodOutputFormat(Answer),
      read: (answer) => readAnswer(answer, mainDishes, names),
      timeoutMs,
    });
    return { ...result, costUsd };
  };
}

/**
 * The model matches names; code decides the verdict.
 * @param {z.infer<typeof Answer>} answer
 * @param {string[]} mainDishes
 * @param {string[]} names
 */
function readAnswer({ dishes }, mainDishes, names) {
  const complete =
    dishes.length === mainDishes.length &&
    dishes.every(({ dish, named_by }, index) => {
      return dish === mainDishes[index] && (named_by === null || names.includes(named_by));
    });
  if (!complete) throw new Error('the answer does not match the given dishes and names');
  const missing = dishes.filter((entry) => entry.named_by === null).map((entry) => `${entry.dish} is not named`);
  return { pass: missing.length === 0, reason: missing.join('; ') };
}

/** @param {string} root @returns {Promise<LabelledCase[]>} */
export async function loadLabels(root) {
  const file = 'evals/judge-labels.jsonl';
  const cases = (await readFile(join(root, file), 'utf8'))
    .trimEnd()
    .split('\n')
    .map((line, index) => {
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        throw new SetupError(`${file}:${index + 1}: not valid JSON`);
      }
      if (typeof entry?.id !== 'string' || !entry.main_dishes?.length || !Array.isArray(entry.items))
        throw new SetupError(`${file}:${index + 1}: id, main_dishes or items is missing`);
      return entry;
    });
  if (cases.length < MIN_CASES) throw new SetupError(`${file}: ${cases.length} cases, at least ${MIN_CASES} needed`);
  const unlabelled = cases.filter((entry) => entry.label !== 'pass' && entry.label !== 'fail');
  if (unlabelled.length)
    throw new SetupError(`${file}: no label from the user: ${unlabelled.map((entry) => entry.id).join(', ')}`);
  return cases;
}

/** Stops an eval run that could leave too little of the month for the app. @param {string} logFile @param {number} maxCost */
export async function checkBudget(logFile, maxCost) {
  const left = roundUsd(MONTH_LIMIT_USD - (await monthSpendUsd(logFile)) - maxCost);
  if (left < APP_RESERVE_USD)
    throw new SetupError(`not started: it could leave less than $${APP_RESERVE_USD} of the month for the app`);
}

/**
 * Share of user-labelled cases where the judge gives the user's label.
 * @param {{ root: string, logFile: string, judge: JudgeFn }} options
 * @returns {Promise<Agreement>}
 */
export async function checkAgreement({ root, logFile, judge }) {
  const cases = await loadLabels(root);
  const maxCost = cases.length * MAX_JUDGE_COST_USD;
  console.log(`estimated cost: at most $${maxCost.toFixed(2)} (${cases.length} judge calls)`);
  await checkBudget(logFile, maxCost);

  let costUsd = 0;
  /** @param {LabelledCase} entry @returns {Promise<Agreement['disagreed']>} */
  const compare = async ({ id, main_dishes, items, label }) => {
    try {
      const verdict = await judge(
        main_dishes,
        items.map((name) => ({ name, grams: 0, kcal: 0 })),
      );
      costUsd += verdict.costUsd;
      const given = verdict.pass ? 'pass' : 'fail';
      if (given === label) return [];
      const reason = verdict.reason && ` (${verdict.reason})`;
      return [{ id, reason: `user: ${label}, judge: ${given}${reason}` }];
    } catch (error) {
      return [{ id, reason: `judge call failed: ${error instanceof Error ? error.message : error}` }];
    }
  };
  /** @type {Agreement['disagreed']} */
  const disagreed = [];
  for (let start = 0; start < cases.length; start += CONCURRENCY) {
    const batch = await Promise.all(cases.slice(start, start + CONCURRENCY).map(compare));
    disagreed.push(...batch.flat());
  }
  const agreement = (cases.length - disagreed.length) / cases.length;
  return { total: cases.length, agreement, passed: agreement >= MIN_AGREEMENT, disagreed, costUsd };
}

async function main() {
  const args = process.argv.slice(2);
  const model = args.length === 0 ? 'fake' : args[1];
  if (args.length && (args.length !== 2 || args[0] !== '--model' || (model !== 'fake' && model !== 'real'))) {
    console.error(`wrong arguments: ${args.join(' ')}\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  try {
    if (model === 'fake') {
      const cases = await loadLabels(ROOT);
      console.log(`E2 judge · ${cases.length} labelled cases · agreement not run · model: fake`);
      return;
    }
    if (!process.env.ANTHROPIC_API_KEY)
      throw new SetupError('pending: model access — ANTHROPIC_API_KEY is not set in .env');
    const logFile = join(ROOT, 'data/llm-calls.jsonl');
    const result = await checkAgreement({ root: ROOT, logFile, judge: createDishJudge({ logFile }) });
    for (const { id, reason } of result.disagreed) console.log(`  ✗ ${id}: ${reason}`);
    const share = `${Math.floor(result.agreement * 100)}% / ${MIN_AGREEMENT * 100}%`;
    console.log(
      `E2 judge · ${result.total} cases · agreement ${share} · ${result.passed ? 'pass' : 'not a pass'}` +
        ` · cost $${result.costUsd.toFixed(4)} · model: ${MODEL}`,
    );
    process.exitCode = result.passed ? 0 : 1;
  } catch (error) {
    if (!(error instanceof SetupError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}

if (import.meta.main) await main();
