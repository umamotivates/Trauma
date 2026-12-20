/**
 * QUBOBuilder & QUBO-to-Ising Transformer
 * Constructs a genuine Quadratic Unconstrained Binary Optimisation formulation:
 *
 *   min_z  z^T Q z + offset
 *
 * Decision variables:
 *   - x(i, j) ∈ {0,1}: patient i assigned to ELIGIBLE hospital j (ineligible pairs pruned!)
 *   - x(i, U) ∈ {0,1}: patient i placed in explicit unresolved/escalation state
 *   - s(j, k) ∈ {0,1}: binary slack variables for inequality capacity constraint
 *                      sum_{i} x(i, j) + sum_{k} w_{j,k} s(j, k) = C_j
 *     Using binary slack encoding ensures unused hospital capacity is NEVER penalised!
 *
 * Objective:
 *   sum_{i,j} c_{i,j} x_{i,j}
 *   + P_unres * sum_i x_{i,U}
 *   + P_assign * sum_i (sum_{j in E_i} x_{i,j} + x_{i,U} - 1)^2
 *   + P_cap * sum_j (sum_{i: j in E_i} x_{i,j} + sum_k w_{j,k} s_{j,k} - C_j)^2
 *
 * Ising transformation via x_a = (1 - sigma_a) / 2, sigma_a ∈ {-1, +1}.
 */

import {
  IsingModel,
  PatientAssignment,
  QUBOProblem,
  QUBOVariable,
  ScenarioData,
  UncertaintyParameters,
} from './types';

function addQ(qMap: Record<string, number>, i: number, j: number, val: number): void {
  if (Math.abs(val) < 1e-12) return;
  const a = i <= j ? i : j;
  const b = i <= j ? j : i;
  const key = `${a},${b}`;
  qMap[key] = (qMap[key] ?? 0) + val;
}

/**
 * Generates minimal binary encoding weights summing to target capacity C >= 1.
 * Example: C=6 -> [1, 2, 3], C=5 -> [1, 2, 2], C=4 -> [1, 2, 1].
 */
export function binarySlackWeights(capacity: number): number[] {
  const weights: number[] = [];
  let rem = Math.max(0, Math.floor(capacity));
  let power = 1;
  while (rem > 0) {
    const w = Math.min(power, rem);
    weights.push(w);
    rem -= w;
    power *= 2;
  }
  return weights;
}

export function formatBigPow(base: number, exp: number): string {
  if (base <= 0) return '0';
  if (exp === 0) return '1';
  const val = BigInt(base) ** BigInt(exp);
  const str = val.toString();
  if (str.length <= 24) {
    return str.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  return `${str[0]}.${str.slice(1, 4)} × 10^${str.length - 1}`;
}

export interface QUBOPenaltyConfig {
  penaltyAssign: number;
  penaltyCapacity: number;
  penaltyUnresolved: number;
  maxEligiblePerPatient?: number; // optional pruning for small quantum circuit exports
}

export function buildQUBO(
  scenario: ScenarioData,
  params: UncertaintyParameters,
  penalties: QUBOPenaltyConfig
): QUBOProblem {
  const variables: QUBOVariable[] = [];
  const qMap: Record<string, number> = {};
  let offset = 0;

  const patientVars: Record<string, { varIdx: number; hospitalId: string | null }[]> = {};
  const hospitalAssignVars: Record<string, number[]> = {};
  const patientEligibleHospitals: Record<string, string[]> = {};
  const hospitalCapacities: Record<string, number> = {};

  for (const h of scenario.observedHospitals) {
    hospitalAssignVars[h.id] = [];
    hospitalCapacities[h.id] = h.simulatedCapacity;
  }

  let numAssignVars = 0;
  let numUnresolvedVars = 0;
  let numPrunedIneligible = 0;

  // 1. Decision variables x(i, j) for eligible pairs + x(i, U)
  for (const p of scenario.patients) {
    patientVars[p.id] = [];
    patientEligibleHospitals[p.id] = [];

    const candidates = scenario.observedHospitals
      .map((h) => ({ h, score: scenario.costMatrix[p.id]?.[h.id] }))
      .filter((x) => {
        if (!x.score) return false;
        const ok = x.score.eligibleDirect || (params.allowStabilisationFirst && x.score.eligibleStabilisationFirst);
        if (!ok) numPrunedIneligible++;
        return ok;
      })
      .sort((a, b) => a.score.expectedTotalCostMin - b.score.expectedTotalCostMin);

    const limited = penalties.maxEligiblePerPatient
      ? candidates.slice(0, penalties.maxEligiblePerPatient)
      : candidates;

    for (const c of limited) {
      const idx = variables.length;
      const prioWeight = p.priority === 1 ? 1.0 : p.priority === 2 ? 0.96 : 0.92;
      const linCost = Number((c.score.expectedTotalCostMin * prioWeight).toFixed(3));
      variables.push({
        index: idx,
        name: `x_${p.id}_${c.h.id}`,
        type: 'assign',
        patientId: p.id,
        hospitalId: c.h.id,
        linearCost: linCost,
      });
      addQ(qMap, idx, idx, linCost);
      patientVars[p.id].push({ varIdx: idx, hospitalId: c.h.id });
      hospitalAssignVars[c.h.id].push(idx);
      patientEligibleHospitals[p.id].push(c.h.id);
      numAssignVars++;
    }

    // Explicit unresolved variable x(i, U)
    const uIdx = variables.length;
    variables.push({
      index: uIdx,
      name: `x_${p.id}_UNRES`,
      type: 'unresolved',
      patientId: p.id,
      hospitalId: undefined,
      linearCost: penalties.penaltyUnresolved,
    });
    addQ(qMap, uIdx, uIdx, penalties.penaltyUnresolved);
    patientVars[p.id].push({ varIdx: uIdx, hospitalId: null });
    numUnresolvedVars++;
  }

  // 2. Equality constraint: for each patient i, (sum_v x_v - 1)^2
  //    = sum_v (-1)*x_v + 2 * sum_{u < v} x_u x_v + 1
  const Pa = penalties.penaltyAssign;
  for (const p of scenario.patients) {
    const vars = patientVars[p.id].map((v) => v.varIdx);
    offset += Pa * 1;
    for (let a = 0; a < vars.length; a++) {
      addQ(qMap, vars[a], vars[a], -Pa);
      for (let b = a + 1; b < vars.length; b++) {
        addQ(qMap, vars[a], vars[b], 2 * Pa);
      }
    }
  }

  // 3. Inequality capacity constraint with binary slack encoding:
  //    For each hospital j with potential demand > C_j:
  //      (sum_{i} x_{i,j} + sum_{k} w_{j,k} s_{j,k} - C_j)^2
  //    If potential demand <= C_j, constraint is automatically satisfied — no slack vars needed!
  const Pc = penalties.penaltyCapacity;
  let numSlackVars = 0;
  for (const h of scenario.observedHospitals) {
    const assignList = hospitalAssignVars[h.id];
    const cap = Math.max(0, h.simulatedCapacity);
    if (assignList.length <= cap) continue; // automatically feasible

    const terms: { idx: number; weight: number }[] = assignList.map((idx) => ({ idx, weight: 1 }));
    const slackWeights = binarySlackWeights(cap);
    for (let k = 0; k < slackWeights.length; k++) {
      const sIdx = variables.length;
      variables.push({
        index: sIdx,
        name: `s_${h.id}_${k}`,
        type: 'slack',
        hospitalId: h.id,
        slackBit: k,
        slackWeight: slackWeights[k],
        linearCost: 0,
      });
      terms.push({ idx: sIdx, weight: slackWeights[k] });
      numSlackVars++;
    }

    offset += Pc * cap * cap;
    for (let a = 0; a < terms.length; a++) {
      const wa = terms[a].weight;
      addQ(qMap, terms[a].idx, terms[a].idx, Pc * (wa * wa - 2 * cap * wa));
      for (let b = a + 1; b < terms.length; b++) {
        const wb = terms[b].weight;
        addQ(qMap, terms[a].idx, terms[b].idx, Pc * 2 * wa * wb);
      }
    }
  }

  // Count off-diagonal quadratic terms
  let numQuadraticTerms = 0;
  for (const key of Object.keys(qMap)) {
    const [a, b] = key.split(',').map(Number);
    if (a !== b && Math.abs(qMap[key]) > 1e-12) {
      numQuadraticTerms++;
    }
  }

  // Build dense matrix only up to 48 vars to keep memory/UI fast
  const n = variables.length;
  const denseLimit = Math.min(n, 48);
  const denseMatrix: number[][] = Array.from({ length: denseLimit }, () => new Array<number>(denseLimit).fill(0));
  for (const [key, val] of Object.entries(qMap)) {
    const [a, b] = key.split(',').map(Number);
    if (a < denseLimit && b < denseLimit) {
      denseMatrix[a][b] = Number(val.toFixed(2));
    }
  }

  // Reduced search space product across patient choice counts
  let reducedBig = BigInt(1);
  for (const p of scenario.patients) {
    reducedBig *= BigInt(Math.max(1, patientEligibleHospitals[p.id].length + 1));
  }
  const redStr = reducedBig.toString();
  const reducedSearchSpace =
    redStr.length <= 24 ? redStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : `${redStr[0]}.${redStr.slice(1, 4)} × 10^${redStr.length - 1}`;

  return {
    variables,
    qMap,
    denseMatrix,
    offset: Number(offset.toFixed(3)),
    penaltyAssign: Pa,
    penaltyCapacity: Pc,
    penaltyUnresolved: penalties.penaltyUnresolved,
    numAssignVars,
    numUnresolvedVars,
    numSlackVars,
    numPrunedIneligible,
    numQuadraticTerms,
    patientEligibleHospitals,
    hospitalCapacities,
    rawSearchSpace: formatBigPow(scenario.observedHospitals.length, scenario.patients.length),
    reducedSearchSpace,
  };
}

/**
 * Evaluates exact QUBO objective energy E(z) = z^T Q z + offset directly.
 */
export function evaluateQUBOEnergy(qubo: QUBOProblem, state: number[]): number {
  let e = qubo.offset;
  for (const [key, val] of Object.entries(qubo.qMap)) {
    const [a, b] = key.split(',').map(Number);
    if (a === b) {
      if (state[a] === 1) e += val;
    } else {
      if (state[a] === 1 && state[b] === 1) e += val;
    }
  }
  return e;
}

/**
 * Exact QUBO -> Ising transformation using x_a = (1 - sigma_a) / 2, where sigma_a ∈ {-1, +1}.
 * Guarantees E_Ising(sigma) === E_QUBO(x) for every binary vector x!
 */
export function quboToIsing(qubo: QUBOProblem): IsingModel {
  const n = qubo.variables.length;
  const h = new Array<number>(n).fill(0);
  const couplings: { i: number; j: number; J: number }[] = [];
  let offset = qubo.offset;

  for (const [key, qVal] of Object.entries(qubo.qMap)) {
    const [i, j] = key.split(',').map(Number);
    if (i === j) {
      // q_ii * (1 - s_i)/2 = q_ii/2 - (q_ii/2) s_i
      offset += qVal / 2;
      h[i] += -qVal / 2;
    } else {
      // q_ij * (1 - s_i)(1 - s_j)/4 = q_ij/4 - q_ij/4 s_i - q_ij/4 s_j + q_ij/4 s_i s_j
      offset += qVal / 4;
      h[i] += -qVal / 4;
      h[j] += -qVal / 4;
      couplings.push({ i, j, J: Number((qVal / 4).toFixed(6)) });
    }
  }

  return {
    numSpins: n,
    h: h.map((v) => Number(v.toFixed(6))),
    couplings,
    offset: Number(offset.toFixed(6)),
    spinLabels: qubo.variables.map((v) => v.name),
  };
}

export function evaluateIsingEnergy(ising: IsingModel, spins: number[]): number {
  let e = ising.offset;
  for (let i = 0; i < ising.numSpins; i++) {
    e += ising.h[i] * spins[i];
  }
  for (const c of ising.couplings) {
    e += c.J * spins[c.i] * spins[c.j];
  }
  return e;
}

/**
 * Decodes a binary QUBO state into structured patient assignments and counts raw constraint violations.
 */
export function decodeQUBOState(
  qubo: QUBOProblem,
  scenario: ScenarioData,
  state: number[]
): {
  assignments: PatientAssignment[];
  violations: number;
  isFeasible: boolean;
} {
  const byPatient = new Map<string, QUBOVariable[]>();
  for (const p of scenario.patients) byPatient.set(p.id, []);
  for (const v of qubo.variables) {
    if (v.type !== 'slack' && v.patientId && state[v.index] === 1) {
      byPatient.get(v.patientId)?.push(v);
    }
  }

  let violations = 0;
  const hospLoad: Record<string, number> = {};
  const assignments: PatientAssignment[] = [];

  for (const p of scenario.patients) {
    const picked = byPatient.get(p.id) ?? [];
    if (picked.length !== 1) {
      violations += Math.abs(picked.length - 1) || 1;
    }
    const chosen = picked.find((v) => v.type === 'assign') ?? picked[0];
    if (!chosen || chosen.type === 'unresolved' || !chosen.hospitalId) {
      assignments.push({
        patientId: p.id,
        hospitalId: null,
        ambulanceId: null,
        status: 'unresolved',
        observedExpectedCostMin: qubo.penaltyUnresolved,
        reason: 'QUBO solution selected explicit unresolved/escalation variable.',
      });
    } else {
      hospLoad[chosen.hospitalId] = (hospLoad[chosen.hospitalId] ?? 0) + 1;
      const sc = scenario.costMatrix[p.id]?.[chosen.hospitalId];
      assignments.push({
        patientId: p.id,
        hospitalId: chosen.hospitalId,
        ambulanceId: null,
        status: sc?.eligibleDirect ? 'assigned' : 'stabilisation_first',
        observedExpectedCostMin: sc?.expectedTotalCostMin ?? chosen.linearCost,
        reason: `QUBO binary variable ${chosen.name}=1 (${(sc?.expectedTotalCostMin ?? chosen.linearCost).toFixed(1)} min-eq).`,
      });
    }
  }

  for (const h of scenario.observedHospitals) {
    const load = hospLoad[h.id] ?? 0;
    if (load > h.simulatedCapacity) {
      violations += load - h.simulatedCapacity;
    }
  }

  return {
    assignments,
    violations,
    isFeasible: violations === 0,
  };
}
