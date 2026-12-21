import { readFile } from 'node:fs/promises';
import { createEstimator } from '../server/core/estimator.js';
import { preparePhoto } from '../server/core/image-prep.js';

/**
 * The app's own path for an eval photo: ImagePrep, then the Estimator.
 * @param {Omit<Parameters<typeof createEstimator>[0], 'origin'>} options
 * @returns {import('./run.js').EstimateFn}
 */
export function createEvalEstimate(options) {
  const estimate = createEstimator({ ...options, origin: 'eval' });
  return async (photoPath) => estimate(await preparePhoto(await readFile(photoPath)));
}
