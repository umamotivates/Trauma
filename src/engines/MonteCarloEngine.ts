/**
 * MonteCarloEngine
 * Executes paired comparative benchmarking across identical scenario instances.
 * Reports unresolved rates separately and never hides classical advantages.
 */

import {
  solveClassicalMinCostFlow,
  solveExactExhaustive,
  solveGreedyUncertainty,
  solveNearestEligible,
  solveNearestHospital,
} from './ClassicalAllocationSolver';
import { DEFAULT_SYNTHETIC_HOSPITALS } from './HospitalCapabilityEngine';
import { createDefaultRaichurNetwork } from './RoadNetworkEngine';
import { generateScenario } from './ScenarioGenerator';
import { DEFAULT_SA_PARAMS, solveWithQUBOSA } from './SimulatedAnnealingSolver';
import { pairedDifferenceCI, summarizeMetric } from './StatisticalAnalysisEngine';
import {
  AlgorithmId,
  AlgorithmMonteCarloStats,
  AllocationBenchmarkResult,
  MonteCarloConfig,
  MonteCarloResult,
  ScenarioData,
  UncertaintyParameters,
} from './types';
import { DEFAULT_UNCERTAINTY_PARAMS } from './UncertaintyModel';

export const ALGORITHM_LABELS: Record<AlgorithmId, string> = {
  nearest_hospital: 'Baseline A — Nearest Hospital',
  nearest_eligible: 'Baseline B — Nearest Eligible Trauma',
  greedy_uncertainty: 'Baseline C — Greedy Uncertainty-Aware',
  classical_min_cost_flow: 'Baseline D — Classical Min-Cost Flow',
  qubo_sa: 'Proposed E — QUBO + Simulated Annealing',
  exact_exhaustive: 'Reference F — Exact Exhaustive',
};

export function runAllBenchmarksOnScenario(
  scenario: ScenarioData,
  algorithms: AlgorithmId[],
  params: UncertaintyParameters = DEFAULT_UNCERTAINTY_PARAMS,
  saOverrides?: { iterationsPerRestart?: number; restarts?: number; seed?: number; penaltyAssign?: number; penaltyCapacity?: number }
): AllocationBenchmarkResult[] {
  const results: AllocationBenchmarkResult[] = [];
  let exactObj: number | null = null;

  if (algorithms.includes('exact_exhaustive') && scenario.patients.length <= 9) {
    const exactRes = solveExactExhaustive(scenario, params);
    if (exactRes) {
      exactObj = exactRes.objectiveValue;
      results.push(exactRes);
    }
  }

  for (const alg of algorithms) {
    if (alg === 'exact_exhaustive') continue;
    let res: AllocationBenchmarkResult | null = null;
    if (alg === 'nearest_hospital') res = solveNearestHospital(scenario, params);
    else if (alg === 'nearest_eligible') res = solveNearestEligible(scenario, params);
    else if (alg === 'greedy_uncertainty') res = solveGreedyUncertainty(scenario, params);
    else if (alg === 'classical_min_cost_flow') res = solveClassicalMinCostFlow(scenario, params);
    else if (alg === 'qubo_sa') {
      res = solveWithQUBOSA(scenario, params, {
        ...DEFAULT_SA_PARAMS,
        penaltyUnresolved: params.unresolvedPenaltyMin,
        ...saOverrides,
      }).benchmark;
    }
    if (res) {
      if (exactObj !== null && exactObj > 0) {
        res.optimalityGapPct = Number((((res.objectiveValue - exactObj) / exactObj) * 100).toFixed(2));
      }
      results.push(res);
    }
  }

  return results;
}

export function executeMonteCarloBatch(
  config: MonteCarloConfig,
  onProgress?: (completed: number, total: number) => void,
  shouldCancel?: () => boolean
): MonteCarloResult {
  const t0 = performance.now();
  const baseHospitals = DEFAULT_SYNTHETIC_HOSPITALS;
  const baseNetwork = createDefaultRaichurNetwork();
  const params: UncertaintyParameters = {
    ...DEFAULT_UNCERTAINTY_PARAMS,
    unresolvedPenaltyMin: config.unresolvedPenaltyMin,
  };

  // Accumulate per-algorithm arrays
  const buckets = new Map<
    AlgorithmId,
    {
      meanAccess: number[];
      penalisedAccess: number[];
      maxWait: number[];
      secondaryTransferRate: number[];
      unsuitableTruthRate: number[];
      unresolvedRate: number[];
      utilisationRate: number[];
      runtimeMs: number[];
      capViolations: number;
      ambConflicts: number;
      feasibleCount: number;
      winsVsNearest: number;
    }
  >();

  const activeAlgs = config.algorithms.filter((a) => a !== 'exact_exhaustive' || config.victimCount <= 8);
  for (const a of activeAlgs) {
    buckets.set(a, {
      meanAccess: [],
      penalisedAccess: [],
      maxWait: [],
      secondaryTransferRate: [],
      unsuitableTruthRate: [],
      unresolvedRate: [],
      utilisationRate: [],
      runtimeMs: [],
      capViolations: 0,
      ambConflicts: 0,
      feasibleCount: 0,
      winsVsNearest: 0,
    });
  }

  const sampleRuns: MonteCarloResult['sampleRuns'] = [];
  const sampleStride = Math.max(1, Math.floor(config.numRuns / 40));
  let completed = 0;
  let cancelled = false;

  // For very large runs (5000 / 10000), scale SA inner budget proportionally to keep runtime responsive
  const adaptiveIters =
    config.numRuns >= 5000
      ? Math.min(config.saIterations, 260)
      : config.numRuns >= 1000
      ? Math.min(config.saIterations, 480)
      : config.saIterations;
  const adaptiveRestarts = config.numRuns >= 5000 ? 1 : config.numRuns >= 1000 ? Math.min(config.saRestarts, 2) : config.saRestarts;

  for (let i = 0; i < config.numRuns; i++) {
    if (shouldCancel?.()) {
      cancelled = true;
      break;
    }
    const runSeed = config.seed + i * 31;
    const scenario = generateScenario({
      preset: config.preset,
      seed: runSeed,
      victimCount: config.victimCount,
      hospitalCount: config.hospitalCount,
      ambulanceCount: config.ambulanceCount,
      baseHospitals,
      baseNetwork,
      missingData: {
        missingCapabilityPct: config.missingDataPct,
        missingReadinessPct: Math.round(config.missingDataPct * 0.85),
        outdatedRecordPct: Math.round(config.missingDataPct * 0.7),
        unknownCapacityPct: Math.round(config.missingDataPct * 0.6),
        unknownAmbulancePct: Math.round(config.missingDataPct * 0.5),
        roadFailurePct: config.roadFailurePct,
        pattern: config.pattern,
      },
      uncertaintyParams: params,
    });

    const results = runAllBenchmarksOnScenario(scenario, activeAlgs, params, {
      iterationsPerRestart: adaptiveIters,
      restarts: adaptiveRestarts,
      seed: runSeed,
    });

    const nearestRes = results.find((r) => r.algorithmId === 'nearest_hospital');
    const sampleMetrics = {} as MonteCarloResult['sampleRuns'][number]['metrics'];

    for (const r of results) {
      const b = buckets.get(r.algorithmId);
      if (!b) continue;
      b.meanAccess.push(r.meanTreatmentAccessMin);
      b.penalisedAccess.push(r.meanPenalisedAccessMin);
      b.maxWait.push(r.maxWaitTimeMin);
      b.secondaryTransferRate.push(r.secondaryTransferRate);
      b.unsuitableTruthRate.push(r.unsuitableTruthRate);
      b.unresolvedRate.push(r.unresolvedRate);
      b.utilisationRate.push(r.utilisationRate);
      b.runtimeMs.push(r.runtimeMs);
      if (r.feasibility.capacityViolations > 0) b.capViolations++;
      if (r.feasibility.ambulanceConflicts > 0) b.ambConflicts++;
      if (r.feasibility.isFeasible) b.feasibleCount++;
      if (nearestRes && r.meanPenalisedAccessMin < nearestRes.meanPenalisedAccessMin - 0.1) {
        b.winsVsNearest++;
      }

      if (i % sampleStride === 0 || i === config.numRuns - 1) {
        sampleMetrics[r.algorithmId] = {
          meanAccess: r.meanTreatmentAccessMin,
          penalisedAccess: r.meanPenalisedAccessMin,
          maxWait: r.maxWaitTimeMin,
          secondaryTransferRate: r.secondaryTransferRate,
          unsuitableRate: r.unsuitableTruthRate,
          unresolvedRate: r.unresolvedRate,
          capacityViolations: r.feasibility.capacityViolations,
          runtimeMs: r.runtimeMs,
        };
      }
    }

    if (i % sampleStride === 0 || i === config.numRuns - 1) {
      sampleRuns.push({ runIndex: i + 1, seed: runSeed, metrics: sampleMetrics });
    }

    completed = i + 1;
    if (onProgress && (completed % Math.max(1, Math.floor(config.numRuns / 50)) === 0 || completed === config.numRuns)) {
      onProgress(completed, config.numRuns);
    }
  }

  const quboBucket = buckets.get('qubo_sa');
  const stats: AlgorithmMonteCarloStats[] = [];

  for (const alg of activeAlgs) {
    const b = buckets.get(alg)!;
    const n = Math.max(1, b.meanAccess.length);
    const entry: AlgorithmMonteCarloStats = {
      algorithmId: alg,
      algorithmName: ALGORITHM_LABELS[alg],
      runs: b.meanAccess.length,
      meanAccessTime: summarizeMetric(b.meanAccess),
      penalisedAccessTime: summarizeMetric(b.penalisedAccess),
      maxWaitTime: summarizeMetric(b.maxWait),
      secondaryTransferRate: summarizeMetric(b.secondaryTransferRate),
      unsuitableTruthRate: summarizeMetric(b.unsuitableTruthRate),
      unresolvedRate: summarizeMetric(b.unresolvedRate),
      utilisationRate: summarizeMetric(b.utilisationRate),
      runtimeMs: summarizeMetric(b.runtimeMs),
      capacityViolationFreq: Number(((b.capViolations / n) * 100).toFixed(1)),
      ambulanceConflictFreq: Number(((b.ambConflicts / n) * 100).toFixed(1)),
      feasibleFreq: Number(((b.feasibleCount / n) * 100).toFixed(1)),
      winsAgainstNearest: b.winsVsNearest,
    };

    if (quboBucket && alg !== 'qubo_sa' && b.penalisedAccess.length === quboBucket.penalisedAccess.length) {
      const diff = pairedDifferenceCI(b.penalisedAccess, quboBucket.penalisedAccess);
      entry.meanDiffVsQuboSa = diff.meanDiff;
      entry.diffCi95Low = diff.ci95Low;
      entry.diffCi95High = diff.ci95High;
      let qWins = 0;
      let tWins = 0;
      let ties = 0;
      for (let i = 0; i < b.penalisedAccess.length; i++) {
        const d = b.penalisedAccess[i] - quboBucket.penalisedAccess[i];
        if (d > 0.2) qWins++;
        else if (d < -0.2) tWins++;
        else ties++;
      }
      entry.quboWinsVsThis = qWins;
      entry.thisWinsVsQubo = tWins;
      entry.tiesVsQubo = ties;
    }

    stats.push(entry);
  }

  return {
    config,
    completedRuns: completed,
    totalElapsedMs: Number((performance.now() - t0).toFixed(1)),
    stats,
    sampleRuns,
    cancelled,
  };
}
