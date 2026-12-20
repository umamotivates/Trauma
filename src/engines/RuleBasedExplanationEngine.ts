/**
 * RuleBasedExplanationEngine
 * Deterministic, API-independent natural-language interpretation engine.
 * Strictly reads structured computational results produced by local engines
 * (Dijkstra, A*, UncertaintyModel, ClassicalAllocationSolver, QUBOBuilder,
 * SimulatedAnnealingSolver, MonteCarloEngine) and NEVER fabricates statistics,
 * hospital capabilities, clinical diagnoses, or quantum advantage claims.
 */

import { AllocationBenchmarkResult, MonteCarloResult, ScenarioData } from './types';

export interface ExplanationContext {
  scenario: ScenarioData | null;
  benchmarks: AllocationBenchmarkResult[];
  monteCarlo: MonteCarloResult | null;
}

export interface ExplanationResult {
  answer: string;
  source: 'local_rule_based';
}

export function generateRuleBasedExplanation(
  question: string,
  ctx: ExplanationContext
): ExplanationResult {
  const q = question.toLowerCase();
  const sections: string[] = [];

  const nearest = ctx.benchmarks.find((b) => b.algorithmId === 'nearest_hospital');
  const nearestElig = ctx.benchmarks.find((b) => b.algorithmId === 'nearest_eligible');
  const flow = ctx.benchmarks.find((b) => b.algorithmId === 'classical_min_cost_flow');
  const qubo = ctx.benchmarks.find((b) => b.algorithmId === 'qubo_sa');
  const exact = ctx.benchmarks.find((b) => b.algorithmId === 'exact_exhaustive');

  const wantsSlack = q.includes('slack') || q.includes('qubo') || q.includes('unused') || q.includes('capacity');
  const wantsUnknown = q.includes('unknown') || q.includes('missing') || q.includes('unverified') || q.includes('data');
  const wantsLimits = q.includes('limitation') || q.includes('jury') || q.includes('iit') || q.includes('validate') || q.includes('honest');
  const wantsCompare =
    q.includes('compare') ||
    q.includes('beat') ||
    q.includes('match') ||
    q.includes('flow') ||
    q.includes('benchmark') ||
    q.includes('result') ||
    q.includes('interpret') ||
    q.includes('quantum') ||
    q.includes('advantage') ||
    sections.length === 0;

  if (wantsSlack) {
    sections.push(
      `QUBO Capacity Encoding (Binary Slack Variables):\n` +
        `For each hospital j with capacity C_j where potential demand exceeds C_j, the QUBO enforces the inequality ∑_i x(i,j) ≤ C_j by introducing binary slack variables s(j,k) with minimal binary weights w_(j,k) summing to C_j:\n` +
        `  P_cap · (∑_i x(i,j) + ∑_k w_(j,k) s(j,k) − C_j)²\n` +
        `When a hospital serves fewer patients than C_j (unused capacity), the slack bits absorb the difference (C_j − load_j), keeping the penalty term at exactly 0. Unused hospital capacity is therefore never penalised. Furthermore, hospitals whose total eligible demand is already ≤ C_j require zero slack variables, reducing QUBO dimension.`
    );
    if (qubo?.quboStats) {
      sections.push(
        `Current Session QUBO Statistics:\n` +
          `• Binary variables: ${qubo.quboStats.variables} (including ${qubo.quboStats.slackVars} slack variables)\n` +
          `• Clinically ineligible pairs pruned: ${qubo.quboStats.prunedIneligible}\n` +
          `• Penalties: P_assign = ${qubo.quboStats.penaltyAssign}, P_cap = ${qubo.quboStats.penaltyCapacity}\n` +
          `• Best objective energy: ${qubo.quboStats.energy}`
      );
    }
  }

  if (wantsUnknown) {
    sections.push(
      `Handling Unknown vs. Unavailable Capabilities:\n` +
        `In rural emergency networks, missing data does not imply readiness. TraumaRoute Q enforces a three-state capability model:\n` +
        `• Confirmed: Uses the configured baseline readiness probability (default 0.94, scaled by data reliability and record freshness).\n` +
        `• Unavailable: Marks the facility ineligible for direct definitive care (only stabilisation-first is considered when permitted by clinical constraints).\n` +
        `• Unknown: Assigned a conservative uncalibrated research prior (default 0.35 — never 1.0) plus an uncertainty exposure penalty λ_u · U(i,j). When exposure exceeds the abstention threshold, the system flags verification or escalation rather than guessing.`
    );
    if (ctx.scenario) {
      sections.push(
        `Current Scenario Mask (${ctx.scenario.name}, Seed ${ctx.scenario.seed}):\n` +
          `• Missing capability rate: ${ctx.scenario.missingData.missingCapabilityPct}%\n` +
          `• Missing readiness rate: ${ctx.scenario.missingData.missingReadinessPct}%\n` +
          `• Pattern: ${ctx.scenario.missingData.pattern}\n` +
          `• Disrupted road segments: ${ctx.scenario.disruptedEdgeIds.length}\n` +
          `Hidden ground truth is strictly isolated from every algorithm and used solely for post-hoc evaluation.`
      );
    }
  }

  if (wantsCompare && !wantsSlack && !wantsUnknown && !wantsLimits) {
    sections.push(buildComparisonSummary(ctx, nearest, nearestElig, flow, qubo, exact));
  } else if (ctx.benchmarks.length > 0 || ctx.monteCarlo) {
    // Always append concise data-backed summary when results exist
    if (wantsCompare && (wantsSlack || wantsUnknown || wantsLimits)) {
      sections.push(buildComparisonSummary(ctx, nearest, nearestElig, flow, qubo, exact));
    }
  }

  if (wantsLimits) {
    sections.push(
      `Scientific & Operational Limitations (Key Jury Disclosures):\n` +
        `• Classical Execution Label: Proposed Method E executes classical simulated annealing on a CPU applied to a quantum-compatible QUBO formulation. It does not run on quantum hardware and does not exhibit quantum tunnelling, entanglement, or superposition.\n` +
        `• Strong Classical Baselines: For linearised assignment costs without inter-patient quadratic terms, Classical Min-Cost Flow solves the global optimum deterministically in polynomial time — often matching or outperforming simulated annealing on speed.\n` +
        `• Synthetic Data & Uncalibrated Priors: All 18 Raichur hospital capability profiles, readiness probabilities, and disaster scenarios are synthetic research data, not verified live clinical feeds.\n` +
        `• Abstention Integrity: Unresolved victims are always reported separately and included in penalised means rather than silently excluded.\n` +
        `• Deployment Requirements: Real-world use would require verified emergency registries, clinical validation, privacy governance, and regulatory approvals.`
    );
  }

  if (sections.length === 0) {
    sections.push(buildComparisonSummary(ctx, nearest, nearestElig, flow, qubo, exact));
  }

  sections.push(
    `Source: Deterministic local rule-based engine (offline-capable, no API key required). Grounded exclusively in computed session data. RESEARCH PROTOTYPE — NOT FOR REAL-WORLD CLINICAL OR EMERGENCY DISPATCH DECISIONS.`
  );

  return {
    answer: sections.join('\n\n'),
    source: 'local_rule_based',
  };
}

function buildComparisonSummary(
  ctx: ExplanationContext,
  nearest?: AllocationBenchmarkResult,
  nearestElig?: AllocationBenchmarkResult,
  flow?: AllocationBenchmarkResult,
  qubo?: AllocationBenchmarkResult,
  exact?: AllocationBenchmarkResult
): string {
  const parts: string[] = [];

  if (ctx.scenario && ctx.benchmarks.length > 0) {
    parts.push(
      `Single-Scenario Analysis — ${ctx.scenario.name} (${ctx.scenario.patients.length} victims, ${ctx.scenario.observedHospitals.length} hospitals, Seed ${ctx.scenario.seed}):`
    );

    if (nearest) {
      parts.push(
        `• Baseline A (Nearest Hospital): Mean access ${nearest.meanTreatmentAccessMin} min (${nearest.meanPenalisedAccessMin} min penalised), ${nearest.secondaryTransferRate}% secondary transfers, ${nearest.feasibility.capacityViolations} capacity violation(s) (${nearest.feasibility.isFeasible ? 'feasible' : 'INFEASIBLE'}).`
      );
    }
    if (nearestElig) {
      parts.push(
        `• Baseline B (Nearest Eligible Trauma): Mean access ${nearestElig.meanTreatmentAccessMin} min, ${nearestElig.secondaryTransferRate}% secondary transfers, ${nearestElig.feasibility.capacityViolations} capacity violation(s), runtime ${nearestElig.runtimeMs} ms.`
      );
    }
    if (flow) {
      parts.push(
        `• Baseline D (Classical Min-Cost Flow): Mean resolved access ${flow.meanTreatmentAccessMin} min (${flow.meanPenalisedAccessMin} min penalised), ${flow.unresolvedCount} unresolved, ${flow.feasibility.capacityViolations} violation(s), runtime ${flow.runtimeMs} ms.`
      );
    }
    if (qubo) {
      parts.push(
        `• Method E (QUBO + Simulated Annealing): Mean resolved access ${qubo.meanTreatmentAccessMin} min (${qubo.meanPenalisedAccessMin} min penalised), ${qubo.unresolvedCount} unresolved, ${qubo.feasibility.capacityViolations} violation(s), runtime ${qubo.runtimeMs} ms.`
      );
    }
    if (exact) {
      parts.push(
        `• Reference F (Exact Exhaustive): Global optimum objective ${exact.objectiveValue} (${exact.runtimeMs} ms).`
      );
    }

    if (flow && qubo) {
      const diff = Number((qubo.meanPenalisedAccessMin - flow.meanPenalisedAccessMin).toFixed(2));
      if (Math.abs(diff) <= 0.5) {
        parts.push(
          `Honest Comparison: QUBO-SA matched Classical Min-Cost Flow within ${Math.abs(diff)} min-eq on penalised cost, while Min-Cost Flow executed faster (${flow.runtimeMs} ms vs ${qubo.runtimeMs} ms).`
        );
      } else if (diff < 0) {
        parts.push(
          `Honest Comparison: On this seed, QUBO-SA achieved a lower penalised cost by ${Math.abs(diff)} min-eq than Min-Cost Flow, though with higher runtime (${qubo.runtimeMs} ms vs ${flow.runtimeMs} ms).`
        );
      } else {
        parts.push(
          `Honest Comparison: Classical Min-Cost Flow outperformed QUBO-SA by ${diff} min-eq on penalised cost and ran faster (${flow.runtimeMs} ms vs ${qubo.runtimeMs} ms). No quantum computational advantage is claimed.`
        );
      }
    }
  } else {
    parts.push(
      `No single-scenario benchmark is currently saved in this session. Open Mass-Casualty / Q-Nav and click "Recompute & Save to Report" to attach live allocation metrics.`
    );
  }

  if (ctx.monteCarlo) {
    const mcLines: string[] = [
      `Monte Carlo Paired Summary (${ctx.monteCarlo.completedRuns} runs, Seed ${ctx.monteCarlo.config.seed}, ${ctx.monteCarlo.config.missingDataPct}% missing data):`,
    ];
    for (const s of ctx.monteCarlo.stats) {
      mcLines.push(
        `• ${s.algorithmName}: Penalised ${s.penalisedAccessTime.mean} ± ${s.penalisedAccessTime.stdDev} min (95% CI [${s.penalisedAccessTime.ci95Low}, ${s.penalisedAccessTime.ci95High}]), 2° transfer ${s.secondaryTransferRate.mean}%, unresolved ${s.unresolvedRate.mean}%, capacity violation freq ${s.capacityViolationFreq}%.`
      );
    }
    const flowMc = ctx.monteCarlo.stats.find((s) => s.algorithmId === 'classical_min_cost_flow');
    if (flowMc && flowMc.quboWinsVsThis !== undefined && flowMc.thisWinsVsQubo !== undefined) {
      mcLines.push(
        `Paired outcome (QUBO-SA vs Min-Cost Flow): ${flowMc.quboWinsVsThis} wins / ${flowMc.thisWinsVsQubo} losses / ${flowMc.tiesVsQubo ?? 0} ties.`
      );
    }
    parts.push(mcLines.join('\n'));
  }

  return parts.join('\n');
}
