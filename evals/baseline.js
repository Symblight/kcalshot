import { join } from 'node:path';
import { FALLBACK_MODEL, MAIN_MODEL } from '../server/core/estimator.js';
import { runCommand } from './run.js';

// Baseline: the same run with the main model, then with the fallback. Takes the ids of the Evals command, e.g. `E1 E4`.
if (import.meta.main) {
  const args = [...process.argv.slice(2), '--model', 'real'];
  const root = join(import.meta.dirname, '..');
  await runCommand({ root, args, models: [MAIN_MODEL, FALLBACK_MODEL] });
}
