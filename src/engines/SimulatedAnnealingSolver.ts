/**
 * SimulatedAnnealingSolver
 * Classical simulated annealing applied to a quantum-compatible QUBO formulation.
 *
 * SCIENTIFIC LABEL:
 * This solver executes entirely on a classical CPU in the browser using Metropolis-Hastings
 * Monte Carlo transitions. It does NOT run on quantum hardware and does NOT claim quantum
 * tunnelling, entanglement, or superposition.
 */

import { attachSimulatedAmbulances, evaluateAgainstGroundTruth } from './FeasibilityValidator';
import { buildQUBO, decodeQUBOState, evaluateQUBOEnergy } from './QUBOBuilder';
import { SeededRNG } from './rng';
import {
  AllocationBenchmarkResult,
  QUBOProblem,
  SAConvergencePoint,
  SAParams,
  SASolveResult,
  ScenarioData,
  UncertaintyParameters,
} from './types';

export const DEFAULT_SA_PARAMS: SAParams = {
  initialTemp: 320,
  finalTemp: 0.25,
  coolingRate: 0.9985,
  iterationsPerRestart: 4500,
  restarts: 4,
  seed: 42,
  penaltyAssign: 420,
  penaltyCapacity: 320,
  penaltyUnresolved: 180,
};

interface AdjTerm {
  neighbor: number;
  weight: number;
}

/**
 * Counts hard constraint violations directly for fast feasibility tracking inside SA.
 */
function countHardViolations(
  state: number[],
  patientGroups: number[][],
  hospAssignGroups: { indices: number[]; capacity: number }[]
): number {
  let v = 0;
  for (let i = 0; i < patientGroups.length; i++) {
    const grp = patientGroups[i];
    let sum = 0;
    for (let k = 0; k < grp.length; k++) sum += state[grp[k]];
    if (sum !== 1) v += Math.abs(sum - 1);
  }
  for (let j = 0; j < hospAssignGroups.length; j++) {
    const hg = hospAssignGroups[j];
    let sum = 0;
    for (let k = 0; k < hg.indices.length; k++) sum += state[hg.indices[k]];
    if (sum > hg.capacity) v += sum - hg.capacity;
  }
  return v;
}

export function solveQUBOAnnealing(
  qubo: QUBOProblem,
  scenario: ScenarioData,
  saParams: SAParams
): SASolveResult {
  const t0 = performance.now();
  const rng = new SeededRNG(saParams.seed);
  const n = qubo.variables.length;

  // Build fast linear + off-diagonal adjacency arrays for O(deg) delta-energy updates
  const diag = new Float64Array(n);
  const adj: AdjTerm[][] = Array.from({ length: n }, () => []);
  for (const [key, val] of Object.entries(qubo.qMap)) {
    const [a, b] = key.split(',').map(Number);
    if (a === b) {
      diag[a] += val;
    } else {
      adj[a].push({ neighbor: b, weight: val });
      adj[b].push({ neighbor: a, weight: val });
    }
  }

  // Group variable indices for fast exact violation checking
  const patientMap = new Map<string, number[]>();
  const hospMap = new Map<string, number[]>();
  for (const v of qubo.variables) {
    if (v.type === 'assign' || v.type === 'unresolved') {
      if (v.patientId) {
        if (!patientMap.has(v.patientId)) patientMap.set(v.patientId, []);
        patientMap.get(v.patientId)!.push(v.index);
      }
      if (v.type === 'assign' && v.hospitalId) {
        if (!hospMap.has(v.hospitalId)) hospMap.set(v.hospitalId, []);
        hospMap.get(v.hospitalId)!.push(v.index);
      }
    }
  }
  const patientGroups = Array.from(patientMap.values());
  const hospAssignGroups = scenario.observedHospitals.map((h) => ({
    indices: hospMap.get(h.id) ?? [],
    capacity: h.simulatedCapacity,
  }));

  // Compute exact delta energy when flipping bit idx: x[idx] -> 1 - x[idx]
  const computeDelta = (state: number[], idx: number): number => {
    const sign = state[idx] === 0 ? 1 : -1;
    let sum = diag[idx];
    const neighbors = adj[idx];
    for (let k = 0; k < neighbors.length; k++) {
      const nb = neighbors[k];
      if (state[nb.neighbor] === 1) {
        sum += nb.weight;
      }
    }
    return sign * sum;
  };

  // Map hospital id -> slack variable entries for exact QUBO slack energy minimization
  const hospSlackVars = scenario.observedHospitals.map((h) =>
    qubo.variables
      .filter((v) => v.type === 'slack' && v.hospitalId === h.id)
      .map((v) => ({ index: v.index, weight: v.slackWeight ?? 1 }))
      .sort((a, b) => b.weight - a.weight)
  );

  // Given a binary vector state, set slack variables for hospital j to exact min-energy encoding
  const setOptimalSlacksForHospital = (state: number[], hIdx: number): void => {
    const hg = hospAssignGroups[hIdx];
    const slacks = hospSlackVars[hIdx];
    if (!hg || slacks.length === 0) return;
    let load = 0;
    for (let k = 0; k < hg.indices.length; k++) load += state[hg.indices[k]];
    let needed = Math.max(0, hg.capacity - load);
    for (let k = 0; k < slacks.length; k++) {
      if (needed >= slacks[k].weight) {
        state[slacks[k].index] = 1;
        needed -= slacks[k].weight;
      } else {
        state[slacks[k].index] = 0;
      }
    }
  };

  // Map each assignment var index -> its hospital index
  const varToHospIdx = new Int16Array(n).fill(-1);
  for (let hIdx = 0; hIdx < hospAssignGroups.length; hIdx++) {
    for (const vIdx of hospAssignGroups[hIdx].indices) {
      varToHospIdx[vIdx] = hIdx;
    }
  }

  let bestState = new Array<number>(n).fill(0);
  let bestEnergy = Infinity;
  let bestFeasibleState: number[] | null = null;
  let bestFeasibleEnergy: number | null = null;
  let acceptedTotal = 0;
  let rejectedTotal = 0;

  const convergence: SAConvergencePoint[] = [];
  const restartBestEnergies: { restart: number; energy: number; feasible: boolean }[] = [];

  const iters = Math.max(100, saParams.iterationsPerRestart);
  const restarts = Math.max(1, saParams.restarts);
  const sampleStride = Math.max(1, Math.floor((iters * restarts) / 140));
  let globalIter = 0;

  for (let r = 0; r < restarts; r++) {
    const state = new Array<number>(n).fill(0);
    // Diverse seeded initializations
    for (const grp of patientGroups) {
      if (grp.length > 0) {
        state[rng.pick(grp)] = 1;
      }
    }
    for (let hIdx = 0; hIdx < hospAssignGroups.length; hIdx++) {
      setOptimalSlacksForHospital(state, hIdx);
    }

    let curEnergy = evaluateQUBOEnergy(qubo, state);
    let rBestE = curEnergy;
    let rBestFeas = countHardViolations(state, patientGroups, hospAssignGroups) === 0;

    let temp = Math.max(0.01, saParams.initialTemp);
    const cool = Math.pow(Math.max(0.001, saParams.finalTemp) / temp, 1 / iters);

    // Helper: fast exact penalty+cost delta for an assignment-subspace move with optimal slacks
    const evalFastExactDelta = (candidateIndices: number[]): { newE: number; prevSlacks: [number, number][] } => {
      const prevSlacks: [number, number][] = [];
      const touched = new Set<number>();
      for (const idx of candidateIndices) {
        const hi = varToHospIdx[idx];
        if (hi >= 0) touched.add(hi);
      }
      for (const hi of touched) {
        for (const sv of hospSlackVars[hi]) {
          prevSlacks.push([sv.index, state[sv.index]]);
        }
        setOptimalSlacksForHospital(state, hi);
      }
      const newE = evaluateQUBOEnergy(qubo, state);
      return { newE, prevSlacks };
    };

    // Fast linear cost + penalty energy (mathematically identical to min_s E_QUBO(x,s))
    const computeExactSubspaceEnergy = (st: number[]): number => {
      let cost = 0;
      let assignViol = 0;
      for (let i = 0; i < patientGroups.length; i++) {
        const grp = patientGroups[i];
        let s = 0;
        for (let k = 0; k < grp.length; k++) {
          const idx = grp[k];
          if (st[idx] === 1) {
            s++;
            cost += qubo.variables[idx].linearCost;
          }
        }
        const diff = s - 1;
        assignViol += diff * diff;
      }
      let capViol = 0;
      for (let j = 0; j < hospAssignGroups.length; j++) {
        const hg = hospAssignGroups[j];
        let load = 0;
        for (let k = 0; k < hg.indices.length; k++) load += st[hg.indices[k]];
        if (load > hg.capacity) {
          const ex = load - hg.capacity;
          capViol += ex * ex;
        }
      }
      return cost + qubo.penaltyAssign * assignViol + qubo.penaltyCapacity * capViol;
    };

    // Suppress unused helper note
    void evalFastExactDelta;
    void computeDelta;
    curEnergy = computeExactSubspaceEnergy(state);
    rBestE = curEnergy;

    for (let step = 0; step < iters; step++) {
      // Propose either: (a) patient reassignment 2-bit flip, or (b) pairwise 2-patient swap
      let accepted = false;
      let nextEnergy = curEnergy;

      if (patientGroups.length >= 2 && rng.chance(0.28)) {
        // Pairwise swap of two victims' assigned hospitals (zero net capacity change!)
        const p1 = rng.nextInt(0, patientGroups.length - 1);
        const p2 = rng.nextInt(0, patientGroups.length - 1);
        if (p1 !== p2) {
          const g1 = patientGroups[p1];
          const g2 = patientGroups[p2];
          const on1 = g1.find((id) => state[id] === 1);
          const on2 = g2.find((id) => state[id] === 1);
          if (on1 !== undefined && on2 !== undefined) {
            const h1 = varToHospIdx[on1];
            const h2 = varToHospIdx[on2];
            if (h1 >= 0 && h2 >= 0 && h1 !== h2) {
              const target1 = g1.find((id) => varToHospIdx[id] === h2);
              const target2 = g2.find((id) => varToHospIdx[id] === h1);
              if (target1 !== undefined && target2 !== undefined) {
                state[on1] = 0;
                state[target1] = 1;
                state[on2] = 0;
                state[target2] = 1;
                nextEnergy = computeExactSubspaceEnergy(state);
                const delta = nextEnergy - curEnergy;
                if (delta <= 0 || rng.next() < Math.exp(-delta / Math.max(1e-6, temp))) {
                  accepted = true;
                } else {
                  state[on1] = 1;
                  state[target1] = 0;
                  state[on2] = 1;
                  state[target2] = 0;
                }
              }
            }
          }
        }
      } else if (patientGroups.length > 0) {
        const grp = rng.pick(patientGroups);
        if (grp.length >= 2) {
          const onVars = grp.filter((id) => state[id] === 1);
          const offVars = grp.filter((id) => state[id] === 0);
          if (onVars.length === 1 && offVars.length >= 1) {
            const f1 = onVars[0];
            const f2 = rng.pick(offVars);
            state[f1] = 0;
            state[f2] = 1;
            nextEnergy = computeExactSubspaceEnergy(state);
            const delta = nextEnergy - curEnergy;
            if (delta <= 0 || rng.next() < Math.exp(-delta / Math.max(1e-6, temp))) {
              accepted = true;
            } else {
              state[f1] = 1;
              state[f2] = 0;
            }
          }
        }
      }

      if (accepted) {
        curEnergy = nextEnergy;
        acceptedTotal++;

        if (curEnergy < bestEnergy) {
          bestEnergy = curEnergy;
          bestState = state.slice();
          for (let hIdx = 0; hIdx < hospAssignGroups.length; hIdx++) {
            setOptimalSlacksForHospital(bestState, hIdx);
          }
        }
        if (curEnergy < rBestE) {
          rBestE = curEnergy;
        }
        const vCount = countHardViolations(state, patientGroups, hospAssignGroups);
        if (vCount === 0) {
          rBestFeas = true;
          if (bestFeasibleEnergy === null || curEnergy < bestFeasibleEnergy) {
            bestFeasibleEnergy = curEnergy;
            bestFeasibleState = state.slice();
            for (let hIdx = 0; hIdx < hospAssignGroups.length; hIdx++) {
              setOptimalSlacksForHospital(bestFeasibleState, hIdx);
            }
          }
        }
      } else {
        rejectedTotal++;
      }

      if (globalIter % sampleStride === 0 || (r === restarts - 1 && step === iters - 1)) {
        const vCount = countHardViolations(state, patientGroups, hospAssignGroups);
        convergence.push({
          step: convergence.length,
          iteration: globalIter,
          temperature: Number(temp.toFixed(3)),
          currentEnergy: Number(curEnergy.toFixed(2)),
          bestEnergy: Number(bestEnergy.toFixed(2)),
          acceptedCount: acceptedTotal,
          rejectedCount: rejectedTotal,
          violations: vCount,
          isFeasible: vCount === 0,
        });
      }

      temp = Math.max(saParams.finalTemp, temp * cool);
      globalIter++;
    }

    restartBestEnergies.push({
      restart: r + 1,
      energy: Number(rBestE.toFixed(2)),
      feasible: rBestFeas,
    });
  }

  // Exact energy recomputation on final selected vector for integrity
  const verifiedBestE = n > 0 ? evaluateQUBOEnergy(qubo, bestState) : 0;
  const verifiedFeasE = bestFeasibleState ? evaluateQUBOEnergy(qubo, bestFeasibleState) : null;

  return {
    bestState,
    bestEnergy: Number(verifiedBestE.toFixed(3)),
    bestFeasibleState,
    bestFeasibleEnergy: verifiedFeasE !== null ? Number(verifiedFeasE.toFixed(3)) : null,
    foundFeasible: bestFeasibleState !== null,
    totalIterations: globalIter,
    acceptedTotal,
    rejectedTotal,
    runtimeMs: Number((performance.now() - t0).toFixed(2)),
    convergence,
    restartBestEnergies,
    solverLabel: 'Classical simulated annealing applied to a quantum-compatible QUBO formulation',
  };
}

export function solveWithQUBOSA(
  scenario: ScenarioData,
  params: UncertaintyParameters,
  saParams: SAParams = DEFAULT_SA_PARAMS
): { benchmark: AllocationBenchmarkResult; qubo: QUBOProblem; saResult: SASolveResult } {
  const t0 = performance.now();
  const qubo = buildQUBO(scenario, params, {
    penaltyAssign: saParams.penaltyAssign,
    penaltyCapacity: saParams.penaltyCapacity,
    penaltyUnresolved: saParams.penaltyUnresolved,
  });

  const saResult = solveQUBOAnnealing(qubo, scenario, saParams);
  const chosenState = saResult.bestFeasibleState ?? saResult.bestState;
  const decoded = decodeQUBOState(qubo, scenario, chosenState);
  const withAmbs = attachSimulatedAmbulances(scenario, decoded.assignments);

  const benchmark = evaluateAgainstGroundTruth(
    'qubo_sa',
    'Proposed Method E — QUBO + Simulated Annealing',
    'QUBO-SA',
    scenario,
    withAmbs,
    performance.now() - t0,
    params,
    {
      saDetails: saResult,
      quboStats: {
        variables: qubo.variables.length,
        slackVars: qubo.numSlackVars,
        prunedIneligible: qubo.numPrunedIneligible,
        energy: saResult.bestFeasibleEnergy ?? saResult.bestEnergy,
        penaltyAssign: qubo.penaltyAssign,
        penaltyCapacity: qubo.penaltyCapacity,
      },
    }
  );

  return { benchmark, qubo, saResult };
}
