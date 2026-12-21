import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/**
 * One attempt to call the model, retries included. Tokens are null when the reply had no usage;
 * `cost_usd` is then the worst-case cost, never 0.
 * @typedef {{ at: string, origin: 'app' | 'eval', kind: 'photo' | 'judge', prompt_version: string, model: string,
 *   tokens_in: number | null, tokens_out: number | null, cost_usd: number, latency_ms: number, status: string }} Call
 */

/** The log cannot be trusted, so the month's spend is unknown. */
export class CallLogError extends Error {}

/** @param {string} file @param {Call} call */
export async function appendCall(file, call) {
  await mkdir(dirname(file), { recursive: true });
  await appendFile(file, JSON.stringify(call) + '\n');
}

/**
 * Cost of all calls in the calendar month of `now`, local time.
 * @param {string} file
 * @param {Date} [now]
 * @returns {Promise<number>}
 */
export async function monthSpendUsd(file, now = new Date()) {
  const lines = (await readLog(file)).split('\n');
  let sum = 0;
  for (const [index, line] of lines.entries()) {
    if (line === '') continue;
    const call = parseLine(line);
    if (!call) throw new CallLogError(`${file}:${index + 1}: not a valid call record`);
    if (call.at.getFullYear() === now.getFullYear() && call.at.getMonth() === now.getMonth()) sum += call.costUsd;
  }
  // Without rounding, many small costs can add up to just below the limit they reach.
  return Math.round(sum * 1e9) / 1e9;
}

/** @param {string} file */
async function readLog(file) {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return ''; // no call yet
    throw new CallLogError(`${file}: cannot be read`, { cause: error });
  }
}

/** @param {string} line @returns {{ at: Date, costUsd: number } | undefined} */
function parseLine(line) {
  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (typeof entry?.at !== 'string' || !Number.isFinite(entry.cost_usd) || entry.cost_usd < 0) return undefined;
  const at = new Date(entry.at);
  return Number.isNaN(at.getTime()) ? undefined : { at, costUsd: entry.cost_usd };
}
