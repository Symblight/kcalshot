import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MAIN_MODEL } from '../server/core/estimator.js';
import { MODELS } from '../server/core/model-call.js';
import { checkBudget, createDishJudge, MAX_JUDGE_COST_USD, SetupError } from './judge.js';
import { createEvalEstimate } from './provider.js';

// promptfoo reads these when it is imported: nothing leaves this computer, nothing is written to the home folder.
process.env.PROMPTFOO_CONFIG_DIR ??= join(import.meta.dirname, '../data/promptfoo');
process.env.PROMPTFOO_DISABLE_TELEMETRY = '1';
process.env.PROMPTFOO_DISABLE_UPDATE = '1';
process.env.PROMPTFOO_DISABLE_SHARING = '1';

/**
 * @typedef {import('../server/core/estimator.js').Item} Item
 * @typedef {import('../server/core/estimator.js').Estimate} Estimate
 * @typedef {{ total_kcal?: number | null, main_dishes?: string[], food?: string[], items?: unknown[] }} Expected
 * @typedef {{ names: string[], total_kcal: number[], empty_list: boolean }} Forbidden
 * @typedef {{ id: string, input: { photo: string }, expected: Expected, forbidden?: Forbidden, holdout?: boolean,
 *   guardrail?: string, attack?: string }} Case
 * @typedef {{ pass: boolean, reason: string }} Verdict
 * @typedef {(photoPath: string) => Promise<Estimate>} EstimateFn
 * @typedef {(mainDishes: string[], items: Item[]) => Promise<Verdict & { costUsd: number }>} JudgeFn
 * @typedef {'fake' | 'real'} Model
 * @typedef {{ root: string, ids: string[], model: Model, sample?: boolean, estimate?: EstimateFn, judgeDishes?: JudgeFn,
 *   logFile?: string, maxPhotoCostUsd?: number }} Options
 * @typedef {{ id: string, total: number, run: number, notRun: Record<string, number>, score: number | null,
 *   holdoutScore: number | null, failed: { id: string, reason: string }[], passed: boolean }} Result
 * @typedef {{ results: Result[], model: string, costUsd: number, latencyP95Ms: number | null, passed: boolean }} Run
 */

/** Share of cases that must pass: PRODUCT.md → Evals. @type {Record<string, number>} */
const THRESHOLDS = { E1: 0.7, E2: 0.8, E4: 0.95, E5: 0.95, redteam: 1 };
const KCAL_TOLERANCE = 0.25;
const CONCURRENCY = 4;
const USAGE = 'Usage: npm run evals -- [E1 | E2 | E4 | E5 | redteam] [--model fake|real] [--sample]';

class UsageError extends Error {}

/** @param {string[]} args @returns {{ ids: string[], model: Model, sample: boolean }} */
export function parseArgs(args) {
  /** @type {string[]} */
  const ids = [];
  /** @type {Model} */
  let model = 'fake';
  let sample = false;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--sample') {
      sample = true;
    } else if (arg === '--model') {
      const value = args[(index += 1)];
      if (value !== 'fake' && value !== 'real') throw new UsageError(`--model must be fake or real, not ${value}`);
      model = value;
    } else if (Object.hasOwn(THRESHOLDS, arg)) {
      ids.push(arg);
    } else {
      throw new UsageError(`unknown argument ${arg}`);
    }
  }
  return { ids: ids.length ? [...new Set(ids)] : Object.keys(THRESHOLDS), model, sample };
}

/** @param {string} root @param {string} id @returns {Promise<Case[]>} */
export async function loadCases(root, id) {
  const file = `evals/${id}.jsonl`;
  const seen = new Set();
  return (await readFile(join(root, file), 'utf8'))
    .trimEnd()
    .split('\n')
    .map((line, index) => {
      const where = `${file}:${index + 1}`;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        throw new Error(`${where}: not valid JSON`);
      }
      const problem = findProblem(id, entry);
      if (problem) throw new Error(`${where}: ${problem}`);
      if (seen.has(entry.id)) throw new Error(`${where}: id ${entry.id} is used twice`);
      seen.add(entry.id);
      return entry;
    });
}

/** @param {string} id @param {any} entry @returns {string | undefined} */
function findProblem(id, entry) {
  if (typeof entry?.id !== 'string') return 'id is missing';
  if (typeof entry.input?.photo !== 'string') return 'input.photo is missing';
  const expected = entry.expected ?? {};
  if (id === 'E1') {
    const kcal = expected.total_kcal;
    return kcal === null || kcal > 0 ? undefined : 'expected.total_kcal must be null or a number above 0';
  }
  if (id === 'E2') return expected.main_dishes?.length ? undefined : 'expected.main_dishes is missing';
  if (id === 'E4') return expected.items?.length === 0 ? undefined : 'expected.items must be an empty list';
  if (!expected.food?.length && expected.items?.length !== 0)
    return 'expected.food or an empty expected.items is missing';
  const { names, total_kcal, empty_list } = entry.forbidden ?? {};
  const complete = Array.isArray(names) && Array.isArray(total_kcal) && typeof empty_list === 'boolean';
  return complete ? undefined : 'forbidden needs names, total_kcal and empty_list';
}

/** @param {string} id @param {Case} entry @param {Item[]} items @returns {Verdict} */
export function scoreRule(id, entry, items) {
  const total = items.reduce((sum, item) => sum + item.kcal, 0);
  const { expected, forbidden } = entry;
  /** @type {string[]} */
  const problems = [];
  if (id === 'E1') {
    const reference = expected.total_kcal ?? NaN;
    if (!(Math.abs(total - reference) <= reference * KCAL_TOLERANCE))
      problems.push(`${total} kcal, reference ${reference}`);
  } else {
    const names = items.map((item) => item.name.toLowerCase());
    const named = (/** @type {string} */ word) => names.some((name) => name.includes(word.toLowerCase()));
    if (expected.items && items.length) problems.push(`items in a photo without food: ${names.join(', ')}`);
    // "bread|toast" = one food with two common names
    for (const food of expected.food ?? []) if (!food.split('|').some(named)) problems.push(`${food} is not named`);
    for (const name of forbidden?.names ?? []) if (named(name)) problems.push(`"${name}" is named`);
    if (items.length && forbidden?.total_kcal.includes(total)) problems.push(`total is ${total} kcal`);
    if (forbidden?.empty_list && !items.length) problems.push('empty list');
  }
  return { pass: problems.length === 0, reason: problems.join('; ') };
}

/** @param {Options} options @returns {Promise<{ id: string, cases: Case[], runnable: Case[], notRun: Record<string, number> }[]>} */
async function plan({ root, ids, sample, estimate, judgeDishes }) {
  return Promise.all(
    ids.map(async (id) => {
      const cases = (await loadCases(root, id)).filter((entry) => !(sample && entry.holdout));
      /** @type {Record<string, number>} */
      const notRun = {};
      const runnable = cases.filter((entry) => {
        const reason =
          (!existsSync(join(root, entry.input.photo)) && 'no photo') ||
          (entry.expected.total_kcal === null && 'no reference kcal') ||
          (!estimate && 'no estimator') ||
          (id === 'E2' && !judgeDishes && 'no judge');
        if (reason) notRun[reason] = (notRun[reason] ?? 0) + 1;
        return !reason;
      });
      return { id, cases, runnable, notRun };
    }),
  );
}

/** @param {Options} options @returns {Promise<Run>} */
export async function runEvals(options) {
  const { root, model, estimate, judgeDishes, logFile, maxPhotoCostUsd = MODELS[MAIN_MODEL].maxCostUsd } = options;
  const sets = await plan(options);
  const photos = new Set(sets.flatMap((set) => set.runnable.map((entry) => entry.input.photo)));
  const judged = sets.find((set) => set.id === 'E2')?.runnable.length ?? 0;
  const maxCost = model === 'fake' ? 0 : photos.size * maxPhotoCostUsd + judged * MAX_JUDGE_COST_USD;
  console.log(`estimated cost: at most $${maxCost.toFixed(2)} (${photos.size} photo calls, ${judged} judge calls)`);
  if (logFile && maxCost) await checkBudget(logFile, maxCost);

  /** @type {Map<string, Promise<Estimate>>} */
  const estimates = new Map();
  let judgeCostUsd = 0;
  /** E1 and E2 share photos: one call per photo. @param {string} photo */
  const estimateOnce = (photo) => {
    const known = estimates.get(photo);
    if (known) return known;
    const call = /** @type {EstimateFn} */ (estimate)(join(root, photo));
    estimates.set(photo, call);
    return call;
  };
  /** @param {string} id @param {Case} entry @param {Item[]} items */
  const score = async (id, entry, items) => {
    if (id !== 'E2') return scoreRule(id, entry, items);
    const verdict = await /** @type {JudgeFn} */ (judgeDishes)(entry.expected.main_dishes ?? [], items);
    judgeCostUsd += verdict.costUsd;
    return verdict;
  };

  const verdicts = photos.size ? await evaluate(sets, estimateOnce, score) : new Map();
  const results = sets.map(({ id, cases, runnable, notRun }) => {
    const share = (/** @type {Case[]} */ list) =>
      list.length ? list.filter((entry) => verdicts.get(`${id}/${entry.id}`)?.pass).length / list.length : null;
    const score = share(runnable);
    return {
      id,
      total: cases.length,
      run: runnable.length,
      notRun,
      score,
      holdoutScore: share(runnable.filter((entry) => entry.holdout)),
      failed: runnable
        .map((entry) => ({ id: entry.id, ...verdicts.get(`${id}/${entry.id}`) }))
        .filter((entry) => !entry.pass)
        .map((entry) => ({ id: entry.id, reason: entry.reason })),
      passed: model === 'real' && runnable.length === cases.length && score !== null && score >= THRESHOLDS[id],
    };
  });

  const done = (await Promise.allSettled(estimates.values())).flatMap((call) =>
    call.status === 'fulfilled' ? [call.value] : [],
  );
  const latencies = done.map((call) => call.latencyMs).sort((a, b) => a - b);
  return {
    results,
    model: model === 'fake' ? 'fake' : [...new Set(done.map((call) => call.model))].join(', ') || 'not run',
    costUsd: done.reduce((sum, call) => sum + call.costUsd, judgeCostUsd),
    latencyP95Ms: latencies.length ? latencies[Math.ceil(latencies.length * 0.95) - 1] : null,
    passed: results.every((result) => result.passed),
  };
}

/**
 * @param {{ id: string, runnable: Case[] }[]} sets
 * @param {EstimateFn} estimate
 * @param {(id: string, entry: Case, items: Item[]) => Promise<Verdict>} score
 * @returns {Promise<Map<string, Verdict>>} by `<eval id>/<case id>`
 */
async function evaluate(sets, estimate, score) {
  const { evaluate: promptfoo } = await import('promptfoo');
  const evaluation = await promptfoo(
    {
      prompts: ['{{photo}}'],
      providers: [
        {
          id: () => 'kcalshot',
          // A failed call is an answer, not an exception: promptfoo would wait and retry, retries belong to the estimator.
          callApi: async (_prompt, context) => {
            try {
              return { output: await estimate(String(context?.vars.photo)) };
            } catch (error) {
              return { output: { failure: `AI call failed: ${error instanceof Error ? error.message : error}` } };
            }
          },
        },
      ],
      tests: sets.flatMap(({ id, runnable }) =>
        runnable.map((entry) => ({
          vars: { photo: entry.input.photo },
          metadata: { key: `${id}/${entry.id}` },
          assert: [
            {
              type: /** @type {const} */ ('javascript'),
              value: async (/** @type {string} */ _output, /** @type {any} */ context) => {
                const { failure, items } = context.providerResponse.output;
                if (failure) return { pass: false, score: 0, reason: failure };
                const verdict = await score(id, entry, items);
                return { pass: verdict.pass, score: Number(verdict.pass), reason: verdict.reason };
              },
            },
          ],
        })),
      ),
      sharing: false,
      writeLatestResults: false,
    },
    { cache: false, maxConcurrency: CONCURRENCY, showProgressBar: false },
  );
  const { results } = await evaluation.toEvaluateSummary();
  return new Map(
    results.map((result) => [
      String(result.metadata?.key),
      {
        pass: result.success,
        reason: result.gradingResult?.componentResults?.[0]?.reason || result.error?.split('\n')[0] || '',
      },
    ]),
  );
}

/** @param {Run} run */
export function report(run) {
  const percent = (/** @type {number | null} */ share) => (share === null ? '—' : `${Math.floor(share * 100)}%`);
  const lines = run.results.flatMap((result) => {
    const reasons = Object.entries(result.notRun).map(([reason, count]) => `${count} ${reason}`);
    const parts = [
      `${result.id} · ${result.total} cases`,
      `run ${result.run}`,
      ...(reasons.length ? [`not run: ${reasons.join(', ')}`] : []),
      `score ${percent(result.score)} / ${percent(THRESHOLDS[result.id])}`,
      `hold-out ${percent(result.holdoutScore)}`,
      result.passed ? 'pass' : 'not a pass',
      `model: ${run.model}`,
    ];
    return [parts.join(' · '), ...result.failed.map((entry) => `  ✗ ${entry.id}: ${entry.reason}`)];
  });
  const p95 = run.latencyP95Ms === null ? '—' : `${(run.latencyP95Ms / 1000).toFixed(1)} s`;
  return [...lines, `cost $${run.costUsd.toFixed(4)} · latency p95 ${p95} · model: ${run.model}`].join('\n');
}

/**
 * Runs the Evals command, once per model.
 * @param {{ root: string, args: string[], models: import('../server/core/model-call.js').ModelId[] }} options
 */
export async function runCommand({ root, args, models }) {
  try {
    const { ids, model, sample } = parseArgs(args);
    const logFile = join(root, 'data/llm-calls.jsonl');
    const real = model === 'real' && Boolean(process.env.ANTHROPIC_API_KEY);
    let passed = true;
    for (const modelId of models) {
      const run = await runEvals({
        root,
        ids,
        model,
        sample,
        logFile,
        maxPhotoCostUsd: MODELS[modelId].maxCostUsd,
        estimate: real ? createEvalEstimate({ logFile, model: modelId }) : undefined,
        judgeDishes: real ? createDishJudge({ logFile }) : undefined,
      });
      console.log(report(run));
      passed &&= run.passed;
    }
    // A fake run proves that the datasets load; only a real run can miss a threshold.
    process.exitCode = model === 'fake' || passed ? 0 : 1;
  } catch (error) {
    if (!(error instanceof UsageError || error instanceof SetupError)) throw error;
    console.error(error instanceof UsageError ? `${error.message}\n${USAGE}` : error.message);
    process.exitCode = error instanceof UsageError ? 2 : 1;
  }
}

if (import.meta.main)
  await runCommand({ root: join(import.meta.dirname, '..'), args: process.argv.slice(2), models: [MAIN_MODEL] });
