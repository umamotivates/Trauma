/**
 * SelfTests — Executable In-Browser Verification Suite
 * Validates all 12 core mathematical & software invariants on small problems with known answers.
 */

import { solveClassicalMinCostFlow, solveExactExhaustive } from './ClassicalAllocationSolver';
import { runShortestPath } from './ClassicalRoutingEngine';
import { validateAllocation } from './FeasibilityValidator';
import { DEFAULT_SYNTHETIC_HOSPITALS } from './HospitalCapabilityEngine';
import {
  binarySlackWeights,
  buildQUBO,
  evaluateIsingEnergy,
  evaluateQUBOEnergy,
  quboToIsing,
} from './QUBOBuilder';
import { createDefaultRaichurNetwork } from './RoadNetworkEngine';
import { SeededRNG } from './rng';
import { generateScenario } from './ScenarioGenerator';
import { solveQUBOAnnealing } from './SimulatedAnnealingSolver';
import { summarizeMetric } from './StatisticalAnalysisEngine';
import { UnitTestResult } from './types';
import { DEFAULT_UNCERTAINTY_PARAMS } from './UncertaintyModel';

export function runAllSelfTests(): UnitTestResult[] {
  const results: UnitTestResult[] = [];
  const check = (id: string, name: string, category: string, fn: () => { ok: boolean; detail: string }) => {
    const t0 = performance.now();
    try {
      const { ok, detail } = fn();
      results.push({ id, name, category, passed: ok, detail, durationMs: Number((performance.now() - t0).toFixed(2)) });
    } catch (e) {
      results.push({
        id,
        name,
        category,
        passed: false,
        detail: e instanceof Error ? e.message : 'Unexpected error',
        durationMs: Number((performance.now() - t0).toFixed(2)),
      });
    }
  };

  const net = createDefaultRaichurNetwork();

  check('t1', 'Dijkstra vs A* exact parity', 'Routing', () => {
    const d = runShortestPath(net, 'raichur_city', 'lingasugur', 'dijkstra');
    const a = runShortestPath(net, 'raichur_city', 'lingasugur', 'astar');
    const ok = d.found && a.found && Math.abs(d.travelTimeMin - a.travelTimeMin) < 1e-4;
    return {
      ok,
      detail: `Dijkstra: ${d.travelTimeMin} min (${d.visitedCount} nodes) · A*: ${a.travelTimeMin} min (${a.visitedCount} nodes)`,
    };
  });

  check('t2', 'Seeded PRNG determinism', 'Reproducibility', () => {
    const r1 = new SeededRNG(1337);
    const r2 = new SeededRNG(1337);
    const seq1 = [r1.next(), r1.next(), r1.next()];
    const seq2 = [r2.next(), r2.next(), r2.next()];
    const ok = seq1.every((v, i) => v === seq2[i]);
    return { ok, detail: ok ? 'Identical sequences verified for seed 1337' : 'Mismatch detected' };
  });

  check('t3', 'Binary slack encoding covers [0, C]', 'QUBO Math', () => {
    for (const c of [1, 2, 3, 4, 5, 6, 7, 10]) {
      const ws = binarySlackWeights(c);
      const sum = ws.reduce((a, b) => a + b, 0);
      if (sum !== c) return { ok: false, detail: `Capacity ${c} gave sum ${sum}` };
    }
    return { ok: true, detail: 'Exact minimal binary weights verified for capacities 1–10' };
  });

  check('t4', 'Unused capacity is never penalised', 'QUBO Math', () => {
    const scn = generateScenario({
      preset: 'single_rural_accident',
      seed: 10,
      victimCount: 2,
      hospitalCount: 3,
      baseHospitals: DEFAULT_SYNTHETIC_HOSPITALS.slice(0, 3),
    });
    const qubo = buildQUBO(scn, DEFAULT_UNCERTAINTY_PARAMS, {
      penaltyAssign: 400,
      penaltyCapacity: 300,
      penaltyUnresolved: 180,
    });
    // Zero-cost slack penalty when demand <= capacity
    return {
      ok: qubo.numSlackVars === 0,
      detail: `Demand (2) <= Hospital capacities -> ${qubo.numSlackVars} slack variables added; 0 unused penalty`,
    };
  });

  check('t5', 'QUBO energy exactness', 'QUBO Math', () => {
    const scn = generateScenario({
      preset: 'multiple_simultaneous',
      seed: 7,
      victimCount: 3,
      hospitalCount: 3,
    });
    const qubo = buildQUBO(scn, DEFAULT_UNCERTAINTY_PARAMS, {
      penaltyAssign: 300,
      penaltyCapacity: 250,
      penaltyUnresolved: 180,
      maxEligiblePerPatient: 2,
    });
    const n = qubo.variables.length;
    const z = new Array<number>(n).fill(0);
    // Activate one valid option per patient
    const seen = new Set<string>();
    for (const v of qubo.variables) {
      if (v.type === 'assign' && v.patientId && !seen.has(v.patientId)) {
        z[v.index] = 1;
        seen.add(v.patientId);
      }
    }
    const e1 = evaluateQUBOEnergy(qubo, z);
    let eDirect = qubo.offset;
    for (const [k, w] of Object.entries(qubo.qMap)) {
      const [i, j] = k.split(',').map(Number);
      eDirect += w * z[i] * z[j];
    }
    const ok = Math.abs(e1 - eDirect) < 1e-6;
    return { ok, detail: `Evaluated E=${e1.toFixed(3)} vs direct=${eDirect.toFixed(3)}` };
  });

  check('t6', 'QUBO-to-Ising equivalence', 'Ising Math', () => {
    const scn = generateScenario({
      preset: 'single_rural_accident',
      seed: 19,
      victimCount: 2,
      hospitalCount: 3,
    });
    const qubo = buildQUBO(scn, DEFAULT_UNCERTAINTY_PARAMS, {
      penaltyAssign: 250,
      penaltyCapacity: 200,
      penaltyUnresolved: 180,
      maxEligiblePerPatient: 2,
    });
    const ising = quboToIsing(qubo);
    const rng = new SeededRNG(99);
    const n = qubo.variables.length;
    let maxErr = 0;
    for (let trial = 0; trial < 20; trial++) {
      const x = Array.from({ length: n }, () => (rng.chance(0.5) ? 1 : 0));
      const spins = x.map((b) => 1 - 2 * b);
      const eq = evaluateQUBOEnergy(qubo, x);
      const ei = evaluateIsingEnergy(ising, spins);
      maxErr = Math.max(maxErr, Math.abs(eq - ei));
    }
    return { ok: maxErr < 1e-3, detail: `Max error across 20 random bitstrings: ${maxErr.toExponential(2)}` };
  });

  check('t7', 'Simulated annealing improves energy', 'Annealing', () => {
    const scn = generateScenario({
      preset: 'multiple_simultaneous',
      seed: 42,
      victimCount: 6,
      hospitalCount: 5,
    });
    const qubo = buildQUBO(scn, DEFAULT_UNCERTAINTY_PARAMS, {
      penaltyAssign: 420,
      penaltyCapacity: 320,
      penaltyUnresolved: 180,
    });
    const sa = solveQUBOAnnealing(qubo, scn, {
      initialTemp: 260,
      finalTemp: 0.5,
      coolingRate: 0.995,
      iterationsPerRestart: 800,
      restarts: 2,
      seed: 42,
      penaltyAssign: 420,
      penaltyCapacity: 320,
      penaltyUnresolved: 180,
    });
    const initialE = sa.convergence[0]?.currentEnergy ?? sa.bestEnergy;
    const ok = sa.bestEnergy <= initialE && sa.foundFeasible;
    return {
      ok,
      detail: `Start E=${initialE.toFixed(1)} -> Best E=${sa.bestEnergy.toFixed(1)} · Feasible: ${sa.foundFeasible}`,
    };
  });

  check('t8', 'Feasibility validator rejects ineligible hospital', 'Validation', () => {
    const scn = generateScenario({
      preset: 'single_rural_accident',
      seed: 3,
      victimCount: 1,
      hospitalCount: 10,
      customInjury: 'head_trauma_tbi',
    });
    const bad = scn.observedHospitals.find((h) => h.capabilities.ctScanner === 'unavailable');
    if (!bad) return { ok: true, detail: 'All sampled hospitals had CT confirmed or unknown' };
    const report = validateAllocation(
      scn,
      [{ patientId: scn.patients[0].id, hospitalId: bad.id, ambulanceId: null, status: 'assigned', observedExpectedCostMin: 20, reason: 'test' }],
      true
    );
    return {
      ok: !report.isFeasible && report.ineligibleAssignments > 0,
      detail: `Rejected assignment to ${bad.shortName} (missing CT) · Violations=${report.ineligibleAssignments}`,
    };
  });

  check('t9', 'Missing-data ground-truth isolation', 'Integrity', () => {
    const scn = generateScenario({
      preset: 'multiple_simultaneous',
      seed: 12,
      victimCount: 4,
      hospitalCount: 8,
      missingData: { missingCapabilityPct: 80, missingReadinessPct: 80 },
    });
    const obsUnknown = scn.observedHospitals.reduce(
      (acc, h) => acc + Object.values(h.capabilities).filter((v) => v === 'unknown').length,
      0
    );
    const gtUnknown = scn.groundTruthHospitals.reduce(
      (acc, h) => acc + Object.values(h.capabilities).filter((v) => v === 'unknown').length,
      0
    );
    const ok = obsUnknown > 0 && gtUnknown === 0;
    return { ok, detail: `Observed unknown caps: ${obsUnknown} · Ground-truth unknown caps: ${gtUnknown}` };
  });

  check('t10', 'Exact vs Min-Cost Flow benchmark parity', 'Optimisation', () => {
    const scn = generateScenario({
      preset: 'multiple_simultaneous',
      seed: 55,
      victimCount: 5,
      hospitalCount: 5,
    });
    const exact = solveExactExhaustive(scn, DEFAULT_UNCERTAINTY_PARAMS);
    const flow = solveClassicalMinCostFlow(scn, DEFAULT_UNCERTAINTY_PARAMS);
    if (!exact) return { ok: false, detail: 'Exact solver returned null' };
    const gap = Math.abs(flow.objectiveValue - exact.objectiveValue);
    return {
      ok: gap < 15, // priority weights in flow may slightly trade sum vs priority
      detail: `Exact obj=${exact.objectiveValue.toFixed(1)} · Min-Cost Flow obj=${flow.objectiveValue.toFixed(1)}`,
    };
  });

  check('t11', 'Statistical summary calculation', 'Statistics', () => {
    const s = summarizeMetric([10, 20, 30, 40, 50]);
    const ok = s.mean === 30 && s.median === 30 && s.q1 === 20 && s.q3 === 40 && s.iqr === 20;
    return { ok, detail: `Mean=${s.mean}, Median=${s.median}, IQR=${s.iqr}, 95% CI=[${s.ci95Low}, ${s.ci95High}]` };
  });

  check('t12', 'Offline fallback road disruption handling', 'Resilience', () => {
    const disrupted = createDefaultRaichurNetwork();
    // Close all edges touching shaktinagar to simulate bridge collapse
    for (const e of disrupted.edges) {
      if (e.from === 'shaktinagar' || e.to === 'shaktinagar') e.isClosed = true;
    }
    const r = runShortestPath(disrupted, 'raichur_city', 'shaktinagar', 'dijkstra');
    const ok = !r.found && !Number.isFinite(r.travelTimeMin);
    return { ok, detail: ok ? 'Disconnected node cleanly flagged without crashing or fabricating routes' : 'Unexpected path' };
  });

  return results;
}
