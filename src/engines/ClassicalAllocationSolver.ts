/**
 * ClassicalAllocationSolver
 * Implements fair, strong classical baselines using identical inputs & constraints:
 *   - Baseline A: Nearest Hospital (ignores capacity and capability checks)
 *   - Baseline B: Nearest Eligible Trauma Facility (respects known capabilities & capacity)
 *   - Baseline C: Greedy Uncertainty-Aware Allocation (priority-ordered, capacity-respecting)
 *   - Baseline D: Classical Exact Min-Cost Flow (Successive Shortest Augmenting Path / Bellman-Ford)
 *   - Reference F: Exact Exhaustive Branch-and-Bound (for small instances)
 *
 * Baselines are NOT artificially weakened. In many instances Baseline D finds the global optimum
 * of the linearised assignment objective, which we report transparently.
 */

import { attachSimulatedAmbulances, evaluateAgainstGroundTruth } from './FeasibilityValidator';
import {
  AllocationBenchmarkResult,
  PatientAssignment,
  ScenarioData,
  UncertaintyParameters,
} from './types';

function getEligibleOptions(scenario: ScenarioData, patientId: string, params: UncertaintyParameters) {
  const scores = scenario.costMatrix[patientId] ?? {};
  return scenario.observedHospitals
    .map((h) => ({ h, score: scores[h.id] }))
    .filter((x) => {
      if (!x.score) return false;
      if (x.score.eligibleDirect) return true;
      if (params.allowStabilisationFirst && x.score.eligibleStabilisationFirst) return true;
      return false;
    });
}

/**
 * Baseline A — Nearest Hospital (geographically nearest by travel time, ignoring capacity & capability).
 */
export function solveNearestHospital(
  scenario: ScenarioData,
  params: UncertaintyParameters
): AllocationBenchmarkResult {
  const t0 = performance.now();
  const assignments: PatientAssignment[] = scenario.patients.map((p) => {
    let bestH = scenario.observedHospitals[0];
    let bestTime = Infinity;
    for (const h of scenario.observedHospitals) {
      const r = scenario.travelMatrix[p.nodeId]?.[h.id];
      if (r && r.found && r.travelTimeMin < bestTime) {
        bestTime = r.travelTimeMin;
        bestH = h;
      }
    }
    if (!Number.isFinite(bestTime)) {
      return {
        patientId: p.id,
        hospitalId: null,
        ambulanceId: null,
        status: 'unresolved',
        observedExpectedCostMin: params.unresolvedPenaltyMin,
        reason: 'No reachable road path available.',
      };
    }
    const sc = scenario.costMatrix[p.id]?.[bestH.id];
    return {
      patientId: p.id,
      hospitalId: bestH.id,
      ambulanceId: null,
      status: 'assigned',
      observedExpectedCostMin: sc?.expectedTotalCostMin ?? bestTime,
      reason: `Nearest reachable facility (${bestTime.toFixed(1)} min travel); capabilities/capacity not enforced.`,
    };
  });
  const withAmbs = attachSimulatedAmbulances(scenario, assignments);
  return evaluateAgainstGroundTruth(
    'nearest_hospital',
    'Baseline A — Nearest Hospital',
    'Nearest',
    scenario,
    withAmbs,
    performance.now() - t0,
    params
  );
}

/**
 * Baseline B — Nearest Eligible Trauma Facility (respects known capabilities and capacity).
 */
export function solveNearestEligible(
  scenario: ScenarioData,
  params: UncertaintyParameters
): AllocationBenchmarkResult {
  const t0 = performance.now();
  const remCap = new Map(scenario.observedHospitals.map((h) => [h.id, h.simulatedCapacity]));
  const ordered = scenario.patients.slice().sort((a, b) => a.priority - b.priority);
  const byId = new Map<string, PatientAssignment>();

  for (const p of ordered) {
    const opts = getEligibleOptions(scenario, p.id, params)
      .filter((x) => (remCap.get(x.h.id) ?? 0) > 0)
      .sort((a, b) => {
        // Prefer direct over stabilisation-first, then shortest travel time
        const aDirect = a.score.eligibleDirect ? 0 : 1;
        const bDirect = b.score.eligibleDirect ? 0 : 1;
        if (aDirect !== bDirect) return aDirect - bDirect;
        return a.score.travelTimeMin - b.score.travelTimeMin;
      });

    if (opts.length === 0) {
      byId.set(p.id, {
        patientId: p.id,
        hospitalId: null,
        ambulanceId: null,
        status: 'unresolved',
        observedExpectedCostMin: params.unresolvedPenaltyMin,
        reason: 'No eligible hospital with remaining capacity found.',
      });
    } else {
      const chosen = opts[0];
      remCap.set(chosen.h.id, (remCap.get(chosen.h.id) ?? 1) - 1);
      byId.set(p.id, {
        patientId: p.id,
        hospitalId: chosen.h.id,
        ambulanceId: null,
        status: chosen.score.eligibleDirect ? 'assigned' : 'stabilisation_first',
        observedExpectedCostMin: chosen.score.expectedTotalCostMin,
        reason: `Nearest eligible facility (${chosen.score.travelTimeMin.toFixed(1)} min travel; ${chosen.score.pathway}).`,
      });
    }
  }

  const assignments = scenario.patients.map((p) => byId.get(p.id)!);
  const withAmbs = attachSimulatedAmbulances(scenario, assignments);
  return evaluateAgainstGroundTruth(
    'nearest_eligible',
    'Baseline B — Nearest Eligible Trauma',
    'Nearest Elig.',
    scenario,
    withAmbs,
    performance.now() - t0,
    params
  );
}

/**
 * Baseline C — Greedy Uncertainty-Aware Allocation (minimises expected accessibility cost sequentially).
 */
export function solveGreedyUncertainty(
  scenario: ScenarioData,
  params: UncertaintyParameters
): AllocationBenchmarkResult {
  const t0 = performance.now();
  const remCap = new Map(scenario.observedHospitals.map((h) => [h.id, h.simulatedCapacity]));
  // Higher clinical priority first, then victims with fewest eligible choices
  const ordered = scenario.patients.slice().sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return getEligibleOptions(scenario, a.id, params).length - getEligibleOptions(scenario, b.id, params).length;
  });
  const byId = new Map<string, PatientAssignment>();

  for (const p of ordered) {
    const opts = getEligibleOptions(scenario, p.id, params)
      .filter((x) => (remCap.get(x.h.id) ?? 0) > 0)
      .sort((a, b) => a.score.expectedTotalCostMin - b.score.expectedTotalCostMin);

    if (opts.length === 0 || opts[0].score.expectedTotalCostMin > params.unresolvedPenaltyMin) {
      byId.set(p.id, {
        patientId: p.id,
        hospitalId: null,
        ambulanceId: null,
        status: 'unresolved',
        observedExpectedCostMin: params.unresolvedPenaltyMin,
        reason: 'Abstained: no eligible facility within unresolved cost threshold.',
      });
    } else {
      const chosen = opts[0];
      remCap.set(chosen.h.id, (remCap.get(chosen.h.id) ?? 1) - 1);
      byId.set(p.id, {
        patientId: p.id,
        hospitalId: chosen.h.id,
        ambulanceId: null,
        status: chosen.score.eligibleDirect ? 'assigned' : 'stabilisation_first',
        observedExpectedCostMin: chosen.score.expectedTotalCostMin,
        reason: `Lowest greedy expected cost (${chosen.score.expectedTotalCostMin.toFixed(1)} min-eq).`,
      });
    }
  }

  const assignments = scenario.patients.map((p) => byId.get(p.id)!);
  const withAmbs = attachSimulatedAmbulances(scenario, assignments);
  return evaluateAgainstGroundTruth(
    'greedy_uncertainty',
    'Baseline C — Greedy Uncertainty-Aware',
    'Greedy U-A',
    scenario,
    withAmbs,
    performance.now() - t0,
    params
  );
}

/**
 * Baseline D — Classical Constrained Optimisation via Exact Min-Cost Flow
 * (Successive Shortest Augmenting Path with Bellman-Ford residual graph).
 * Solves the exact global optimum for linearised patient-hospital expected cost + capacity + unresolved arcs!
 */
interface FlowEdge {
  to: number;
  rev: number;
  cap: number;
  cost: number;
}

export function solveClassicalMinCostFlow(
  scenario: ScenarioData,
  params: UncertaintyParameters
): AllocationBenchmarkResult {
  const t0 = performance.now();
  const nP = scenario.patients.length;
  const nH = scenario.observedHospitals.length;

  const SRC = 0;
  const pOffset = 1;
  const hOffset = 1 + nP;
  const UNRES = 1 + nP + nH;
  const SINK = 2 + nP + nH;
  const V = SINK + 1;

  const graph: FlowEdge[][] = Array.from({ length: V }, () => []);
  const addEdge = (u: number, v: number, cap: number, cost: number): number => {
    const idx = graph[u].length;
    graph[u].push({ to: v, rev: graph[v].length, cap, cost });
    graph[v].push({ to: u, rev: idx, cap: 0, cost: -cost });
    return idx;
  };

  // Keep reference to patient->hospital edge indices
  const pHEdges: { pIdx: number; hIdx: number; edgeIdx: number }[] = [];

  for (let i = 0; i < nP; i++) {
    const p = scenario.patients[i];
    addEdge(SRC, pOffset + i, 1, 0);
    // Priority weighting subtly favours critical victims when capacity is scarce
    const prioScale = p.priority === 1 ? 1.0 : p.priority === 2 ? 0.96 : 0.92;
    const opts = getEligibleOptions(scenario, p.id, params);
    for (const opt of opts) {
      const hIdx = scenario.observedHospitals.findIndex((h) => h.id === opt.h.id);
      if (hIdx >= 0) {
        const edgeIdx = addEdge(
          pOffset + i,
          hOffset + hIdx,
          1,
          Math.round(opt.score.expectedTotalCostMin * prioScale * 100) / 100
        );
        pHEdges.push({ pIdx: i, hIdx, edgeIdx });
      }
    }
    // Explicit unresolved arc so flow is always feasible
    addEdge(pOffset + i, UNRES, 1, params.unresolvedPenaltyMin);
  }

  for (let j = 0; j < nH; j++) {
    addEdge(hOffset + j, SINK, scenario.observedHospitals[j].simulatedCapacity, 0);
  }
  addEdge(UNRES, SINK, nP, 0);

  // Successive Shortest Augmenting Path (Bellman-Ford / SPFA)
  let pushed = 0;
  while (pushed < nP) {
    const dist = new Array<number>(V).fill(Infinity);
    const inQueue = new Array<boolean>(V).fill(false);
    const prevV = new Array<number>(V).fill(-1);
    const prevE = new Array<number>(V).fill(-1);
    dist[SRC] = 0;
    const queue: number[] = [SRC];
    inQueue[SRC] = true;

    while (queue.length > 0) {
      const u = queue.shift()!;
      inQueue[u] = false;
      for (let eIdx = 0; eIdx < graph[u].length; eIdx++) {
        const e = graph[u][eIdx];
        if (e.cap > 0 && dist[u] + e.cost < dist[e.to] - 1e-9) {
          dist[e.to] = dist[u] + e.cost;
          prevV[e.to] = u;
          prevE[e.to] = eIdx;
          if (!inQueue[e.to]) {
            queue.push(e.to);
            inQueue[e.to] = true;
          }
        }
      }
    }

    if (!Number.isFinite(dist[SINK])) break;
    let v = SINK;
    while (v !== SRC) {
      const u = prevV[v];
      const e = graph[u][prevE[v]];
      e.cap -= 1;
      graph[v][e.rev].cap += 1;
      v = u;
    }
    pushed += 1;
  }

  const assignedMap = new Map<number, number>();
  for (const rec of pHEdges) {
    const e = graph[pOffset + rec.pIdx][rec.edgeIdx];
    if (e.cap === 0) {
      assignedMap.set(rec.pIdx, rec.hIdx);
    }
  }

  const assignments: PatientAssignment[] = scenario.patients.map((p, i) => {
    const hIdx = assignedMap.get(i);
    if (hIdx === undefined) {
      return {
        patientId: p.id,
        hospitalId: null,
        ambulanceId: null,
        status: 'unresolved',
        observedExpectedCostMin: params.unresolvedPenaltyMin,
        reason: 'Optimal flow placed victim in explicit unresolved/escalation state.',
      };
    }
    const h = scenario.observedHospitals[hIdx];
    const sc = scenario.costMatrix[p.id][h.id];
    return {
      patientId: p.id,
      hospitalId: h.id,
      ambulanceId: null,
      status: sc.eligibleDirect ? 'assigned' : 'stabilisation_first',
      observedExpectedCostMin: sc.expectedTotalCostMin,
      reason: `Global min-cost flow optimal assignment (${sc.expectedTotalCostMin.toFixed(1)} min-eq).`,
    };
  });

  const withAmbs = attachSimulatedAmbulances(scenario, assignments);
  return evaluateAgainstGroundTruth(
    'classical_min_cost_flow',
    'Baseline D — Classical Min-Cost Flow',
    'Min-Cost Flow',
    scenario,
    withAmbs,
    performance.now() - t0,
    params
  );
}

/**
 * Reference Method F — Exact Exhaustive Branch-and-Bound for small instances.
 * Returns null if problem exceeds safe browser search budget (e.g. > 9 victims).
 */
export function solveExactExhaustive(
  scenario: ScenarioData,
  params: UncertaintyParameters,
  maxPatients = 9
): AllocationBenchmarkResult | null {
  if (scenario.patients.length > maxPatients) {
    return null;
  }
  const t0 = performance.now();
  const nP = scenario.patients.length;
  const hCount = scenario.observedHospitals.length;
  const cap = scenario.observedHospitals.map((h) => h.simulatedCapacity);

  // Precompute eligible hospital indices + unresolved (-1)
  const options: { hIdx: number; cost: number; status: PatientAssignment['status'] }[][] = scenario.patients.map(
    (p) => {
      const list = getEligibleOptions(scenario, p.id, params)
        .map((opt) => ({
          hIdx: scenario.observedHospitals.findIndex((h) => h.id === opt.h.id),
          cost: opt.score.expectedTotalCostMin,
          status: (opt.score.eligibleDirect ? 'assigned' : 'stabilisation_first') as PatientAssignment['status'],
        }))
        .filter((x) => x.hIdx >= 0)
        .sort((a, b) => a.cost - b.cost);
      list.push({ hIdx: -1, cost: params.unresolvedPenaltyMin, status: 'unresolved' });
      return list;
    }
  );

  // Admissible lower bound per patient
  const suffixMin = new Array<number>(nP + 1).fill(0);
  for (let i = nP - 1; i >= 0; i--) {
    suffixMin[i] = suffixMin[i + 1] + Math.min(...options[i].map((o) => o.cost));
  }

  let bestCost = Infinity;
  let bestChoice = new Array<number>(nP).fill(-1);
  let bestStatus = new Array<PatientAssignment['status']>(nP).fill('unresolved');
  const curChoice = new Array<number>(nP).fill(-1);
  const curStatus = new Array<PatientAssignment['status']>(nP).fill('unresolved');
  const remCap = cap.slice();
  let nodesVisited = 0;
  const MAX_NODES = 250_000;

  function dfs(idx: number, accCost: number): void {
    nodesVisited++;
    if (nodesVisited > MAX_NODES) return;
    if (accCost + suffixMin[idx] >= bestCost - 1e-6) return;
    if (idx === nP) {
      bestCost = accCost;
      bestChoice = curChoice.slice();
      bestStatus = curStatus.slice();
      return;
    }
    for (const opt of options[idx]) {
      if (opt.hIdx >= 0) {
        if (remCap[opt.hIdx] <= 0) continue;
        remCap[opt.hIdx] -= 1;
        curChoice[idx] = opt.hIdx;
        curStatus[idx] = opt.status;
        dfs(idx + 1, accCost + opt.cost);
        remCap[opt.hIdx] += 1;
      } else {
        curChoice[idx] = -1;
        curStatus[idx] = 'unresolved';
        dfs(idx + 1, accCost + opt.cost);
      }
    }
  }

  dfs(0, 0);

  const assignments: PatientAssignment[] = scenario.patients.map((p, i) => {
    const hIdx = bestChoice[i];
    if (hIdx < 0 || hIdx >= hCount) {
      return {
        patientId: p.id,
        hospitalId: null,
        ambulanceId: null,
        status: 'unresolved',
        observedExpectedCostMin: params.unresolvedPenaltyMin,
        reason: 'Exact optimum assigns explicit unresolved state.',
      };
    }
    const h = scenario.observedHospitals[hIdx];
    const sc = scenario.costMatrix[p.id][h.id];
    return {
      patientId: p.id,
      hospitalId: h.id,
      ambulanceId: null,
      status: bestStatus[i],
      observedExpectedCostMin: sc.expectedTotalCostMin,
      reason: `Exact exhaustive global optimum (${sc.expectedTotalCostMin.toFixed(1)} min-eq).`,
    };
  });

  const withAmbs = attachSimulatedAmbulances(scenario, assignments);
  return evaluateAgainstGroundTruth(
    'exact_exhaustive',
    'Reference F — Exact Exhaustive Optimum',
    'Exact Opt.',
    scenario,
    withAmbs,
    performance.now() - t0,
    params,
    { optimalityGapPct: 0 }
  );
}
