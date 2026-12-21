import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import * as z from 'zod';
import { CallLogError, monthSpendUsd } from '../storage/call-log.js';
import { callModel } from './model-call.js';

/**
 * @typedef {{ name: string, grams: number, kcal: number }} Item
 * @typedef {{ items: Item[], model: string, costUsd: number, latencyMs: number }} Estimate
 */

/** @type {import('./model-call.js').ModelId} */
export const MAIN_MODEL = 'claude-haiku-5-5';
/** @type {import('./model-call.js').ModelId} */
export const FALLBACK_MODEL = 'claude-sonnet-5-5';
/** BUSINESS.md → Constraints. */
export const MONTH_LIMIT_USD = 5;
const MAX_NAME_LENGTH = 100;

/** The AI call failed, took too long or gave an answer that cannot be used: the same photo can be tried again. */
export class EstimateError extends Error {}

/** No AI call was made: the month's spend is at the limit or not known. */
export class SpendLimitError extends Error {}

const Answer = z.object({
  items: z.array(
    z.object({
      name: z.string().describe('Short food name, 1 to 100 characters'),
      grams: z.number().describe('Edible weight, 1 to 5000'),
      kcal: z.number().describe('Energy of that weight, 0 to 5000'),
    }),
  ),
});

/**
 * @param {{ logFile: string, origin?: 'app' | 'eval', model?: import('./model-call.js').ModelId, client?: Anthropic,
 *   timeoutMs?: number }} options
 * @returns {(photo: Buffer) => Promise<Estimate>} takes the JPEG from ImagePrep; an empty list = no food
 */
export function createEstimator(options) {
  const { logFile, origin = 'app', model = MAIN_MODEL, client = new Anthropic(), timeoutMs = 30_000 } = options;
  return async (photo) => {
    await checkSpend(logFile);
    try {
      const { result: items, ...call } = await callModel({
        client,
        logFile,
        origin,
        kind: 'photo',
        model,
        promptName: 'estimate',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: photo.toString('base64') } },
          { type: 'text', text: 'Estimate this meal.' },
        ],
        format: zodOutputFormat(Answer),
        read: (answer) => checkItems(answer.items),
        timeoutMs,
      });
      return { items, ...call };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new EstimateError(`The AI estimate failed: ${reason}`, { cause: error });
    }
  };
}

/** @param {string} logFile */
async function checkSpend(logFile) {
  let spent;
  try {
    spent = await monthSpendUsd(logFile);
  } catch (error) {
    if (!(error instanceof CallLogError)) throw error;
    throw new SpendLimitError('AI estimates are off: the spend log cannot be read.', { cause: error });
  }
  if (spent >= MONTH_LIMIT_USD)
    throw new SpendLimitError(`AI estimates are off: this month's limit of $${MONTH_LIMIT_USD} is reached.`);
}

/** Cleans the names, then checks the limits; one bad item makes the whole answer unusable. @param {Item[]} items */
export function checkItems(items) {
  return items.map(({ name, grams, kcal }) => {
    const cleanName = name
      .replace(/\r\n|[\n\v\f\r\u0085\u2028\u2029]/g, ' ')
      .replace(/\p{Cc}/gu, '')
      .trim();
    const { length } = [...cleanName];
    if (length < 1 || length > MAX_NAME_LENGTH) throw new Error(`a name has ${length} characters`);
    if (!(grams >= 1 && grams <= 5000)) throw new Error(`${grams} grams`);
    if (!(kcal >= 0 && kcal <= 5000)) throw new Error(`${kcal} kcal`);
    return { name: cleanName, grams, kcal };
  });
}
