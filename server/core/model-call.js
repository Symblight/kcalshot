import Anthropic from '@anthropic-ai/sdk';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { appendCall } from '../storage/call-log.js';

const PROMPTS = join(import.meta.dirname, '../../prompts');

/**
 * Prices and call settings: tech-overview → LLM. `maxCostUsd` is the highest price of one attempt.
 * @satisfies {Record<string, { usdPerToken: { in: number, out: number }, maxCostUsd: number,
 *   params: Pick<Anthropic.MessageCreateParamsNonStreaming, 'max_tokens' | 'thinking'>, effort: 'low' | 'medium' }>}
 */
export const MODELS = {
  'claude-haiku-5-5': {
    usdPerToken: { in: 0.1 / 1e6, out: 0.5 / 1e6 },
    maxCostUsd: 0.003,
    params: { max_tokens: 4000 },
    effort: 'medium',
  },
  'claude-sonnet-5-5': {
    usdPerToken: { in: 2 / 1e6, out: 10 / 1e6 },
    maxCostUsd: 0.0194,
    params: { max_tokens: 1200, thinking: { type: 'between_tools' } },
    effort: 'low',
  },
};
/** @typedef {keyof typeof MODELS} ModelId */

/** The model answered, but the answer cannot be used. */
export class MalformedAnswerError extends Error {}

/**
 * Asks the model once, with one retry after a connection error, 429 or 5xx, and logs every attempt with its cost.
 * @template Output, Result
 * @param {object} options
 * @param {Anthropic} options.client
 * @param {string} options.logFile
 * @param {'app' | 'eval'} options.origin
 * @param {'photo' | 'judge'} options.kind
 * @param {ModelId} options.model
 * @param {string} options.promptName file name in `prompts/`, without `.md`
 * @param {Anthropic.MessageParam['content']} options.content
 * @param {import('@anthropic-ai/sdk/lib/parser').AutoParseableOutputFormat<Output>} options.format
 * @param {(output: Output) => Result} options.read turns the answer into the result; throws when it cannot be used
 * @param {number} options.timeoutMs limit for all attempts together
 * @returns {Promise<{ result: Result, model: string, costUsd: number, latencyMs: number }>} `model` = the one that answered
 */
export async function callModel(options) {
  const { client, logFile, origin, kind, model, promptName, content, format, read, timeoutMs } = options;
  const { usdPerToken, maxCostUsd, params, effort } = MODELS[model];
  const system = await readFile(join(PROMPTS, `${promptName}.md`), 'utf8');
  const promptVersion = `${promptName}@${createHash('sha256').update(system).digest('hex').slice(0, 8)}`;
  // The SDK's own timeout ends when the reply starts; the signal also covers the reply body.
  const signal = AbortSignal.timeout(timeoutMs);
  const callStartedAt = Date.now();
  let costUsd = 0;

  const attempt = async () => {
    const startedAt = Date.now();
    /** @type {Anthropic.Usage | undefined} */
    let usage;
    let status = 'malformed';
    try {
      const message = await client.messages.parse(
        { model, ...params, output_config: { effort, format }, system, messages: [{ role: 'user', content }] },
        { maxRetries: 0, signal },
      );
      usage = message.usage;
      if (message.stop_reason !== 'end_turn') throw new Error(`stop reason ${message.stop_reason}`);
      if (message.parsed_output === null) throw new Error('no answer');
      const result = read(message.parsed_output);
      status = 'ok';
      return { result, model: message.model };
    } catch (error) {
      if (signal.aborted) status = 'timeout';
      else if (error instanceof Anthropic.APIConnectionError) status = 'connection_error';
      else if (error instanceof Anthropic.APIError) status = `http_${error.status}`;
      else throw new MalformedAnswerError(`malformed ${kind} answer`, { cause: error });
      throw error;
    } finally {
      const attemptCost = usage
        ? usage.input_tokens * usdPerToken.in + usage.output_tokens * usdPerToken.out
        : maxCostUsd;
      costUsd += attemptCost;
      await appendCall(logFile, {
        at: new Date(startedAt).toISOString(),
        origin,
        kind,
        prompt_version: promptVersion,
        model,
        tokens_in: usage?.input_tokens ?? null,
        tokens_out: usage?.output_tokens ?? null,
        cost_usd: roundUsd(attemptCost),
        latency_ms: Date.now() - startedAt,
        status,
      });
    }
  };

  const answer = await attempt().catch((error) => {
    if (signal.aborted || !isRetryable(error)) throw error;
    return attempt();
  });
  return { ...answer, costUsd: roundUsd(costUsd), latencyMs: Date.now() - callStartedAt };
}

/** Without rounding, sums of small costs drift. @param {number} usd */
export const roundUsd = (usd) => Math.round(usd * 1e9) / 1e9;

/** @param {unknown} error */
function isRetryable(error) {
  if (error instanceof Anthropic.APIConnectionError) return true;
  return error instanceof Anthropic.APIError && (error.status === 429 || error.status >= 500);
}
