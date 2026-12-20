/**
 * Web Worker for non-blocking Monte Carlo simulations (100 – 10,000 runs)
 */

import { executeMonteCarloBatch } from '../engines/MonteCarloEngine';
import { MonteCarloConfig } from '../engines/types';

let cancelled = false;

self.onmessage = (event: MessageEvent<{ type: 'start'; config: MonteCarloConfig } | { type: 'cancel' }>) => {
  const msg = event.data;
  if (msg.type === 'cancel') {
    cancelled = true;
    return;
  }

  if (msg.type === 'start') {
    cancelled = false;
    try {
      const result = executeMonteCarloBatch(
        msg.config,
        (completed, total) => {
          self.postMessage({ type: 'progress', completed, total });
        },
        () => cancelled
      );
      self.postMessage({ type: 'complete', result });
    } catch (err) {
      self.postMessage({
        type: 'error',
        message: err instanceof Error ? err.message : 'Simulation worker error',
      });
    }
  }
};
