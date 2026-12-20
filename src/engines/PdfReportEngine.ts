/**
 * PdfReportEngine
 * Pure client-side, API-independent PDF research report generator using jsPDF + jspdf-autotable.
 * Generates publication-grade downloadable PDF reports strictly from actual computed results.
 * Never fabricates statistics, clinical outcomes, or quantum hardware results.
 */

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AllocationBenchmarkResult, MonteCarloResult, ScenarioData } from './types';

function getLastAutoTableY(doc: jsPDF, fallbackY: number): number {
  const rec = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return rec.lastAutoTable?.finalY ?? fallbackY;
}

export function generateResearchReportPDF(
  scenario: ScenarioData | null,
  benchmarks: AllocationBenchmarkResult[],
  monteCarlo: MonteCarloResult | null,
  filename = 'TraumaRoute_Q_Research_Report.pdf'
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const maxWidth = pageWidth - margin * 2;
  let y = 18;

  const ensureSpace = (neededMm: number) => {
    const pageHeight = doc.internal.pageSize.getHeight();
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 18;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin, y);
    y += 1.5;
    doc.setDrawColor(6, 182, 212);
    doc.setLineWidth(0.5);
    doc.line(margin, y, margin + 45, y);
    y += 5;
  };

  const addParagraph = (text: string, fontSize = 9.2, color: [number, number, number] = [51, 65, 85]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(text, maxWidth);
    ensureSpace(lines.length * (fontSize * 0.48) + 3);
    doc.text(lines, margin, y);
    y += lines.length * (fontSize * 0.48) + 3.5;
  };

  // --- Title Header Banner ---
  doc.setFillColor(7, 11, 20);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text('TRAUMAROUTE Q', margin, 14);
  doc.setFontSize(9.5);
  doc.setTextColor(56, 189, 248);
  doc.text('Hybrid Classical-Quantum-Inspired Emergency Navigation & Resource Optimisation', margin, 21);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `IIT Madras Road Safety Hackathon  |  Powered by GenAI Pioneer  |  Generated: ${new Date().toISOString().slice(0, 10)}`,
    margin,
    28
  );

  y = 42;

  // --- Prominent Disclaimer Box ---
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(217, 119, 6);
  doc.roundedRect(margin, y, maxWidth, 12, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(120, 53, 15);
  doc.text('RESEARCH PROTOTYPE — NOT FOR REAL-WORLD CLINICAL OR EMERGENCY DISPATCH DECISIONS.', margin + 3, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.text('All hospital capability profiles, delays, readiness priors, and disaster scenarios are synthetic and unverified.', margin + 3, y + 9.2);
  y += 18;

  // --- 1. Executive Summary ---
  addSectionTitle('1. Executive Summary');
  const nearest = benchmarks.find((b) => b.algorithmId === 'nearest_hospital');
  const flow = benchmarks.find((b) => b.algorithmId === 'classical_min_cost_flow');
  const qubo = benchmarks.find((b) => b.algorithmId === 'qubo_sa');

  if (scenario && benchmarks.length > 0) {
    const execLines: string[] = [
      `This report presents deterministic computational results executed locally without external APIs on the "${scenario.name}" scenario (Seed ${scenario.seed}; ${scenario.patients.length} simulated victims, ${scenario.observedHospitals.length} synthetic hospitals, ${scenario.ambulances.length} simulated ambulances, ${scenario.missingData.missingCapabilityPct}% missing capabilities).`,
    ];
    if (nearest && flow && qubo) {
      execLines.push(
        `Baseline A (Nearest Hospital) produced ${nearest.feasibility.capacityViolations} capacity violation(s) and ${nearest.secondaryTransferRate}% secondary transfers (${nearest.meanTreatmentAccessMin} min mean access). Classical Min-Cost Flow achieved ${flow.meanTreatmentAccessMin} min mean resolved access (${flow.meanPenalisedAccessMin} min penalised, ${flow.unresolvedCount} unresolved, ${flow.feasibility.capacityViolations} violations, ${flow.runtimeMs} ms). Classical simulated annealing on the QUBO formulation achieved ${qubo.meanTreatmentAccessMin} min resolved access (${qubo.meanPenalisedAccessMin} min penalised, ${qubo.unresolvedCount} unresolved, ${qubo.feasibility.capacityViolations} violations, ${qubo.runtimeMs} ms).`
      );
    }
    addParagraph(execLines.join(' '));
  } else {
    addParagraph(
      'This report summarises the TraumaRoute Q computational framework, operating offline without citizen registration, patient QR codes, or mandatory API keys. Run a scenario or Monte Carlo batch to populate live benchmark figures.'
    );
  }

  // --- 2. Scenario Description ---
  addSectionTitle('2. Scenario Description & Data Independence');
  if (scenario) {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.2 },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
      head: [['Parameter', 'Value', 'Notes']],
      body: [
        ['Scenario Preset', scenario.name, `Seed ${scenario.seed}`],
        ['Geographical Region', scenario.roadNetwork.region, `${scenario.roadNetwork.nodes.length} nodes, ${scenario.roadNetwork.edges.length} road segments`],
        ['Simulated Victims', String(scenario.patients.length), `${scenario.incidents.length} incident cluster(s), unidentified records`],
        ['Hospitals / Ambulances', `${scenario.observedHospitals.length} / ${scenario.ambulances.length}`, 'Synthetic hospital capability profiles'],
        ['Missing Data Mask', `${scenario.missingData.missingCapabilityPct}% cap / ${scenario.missingData.missingReadinessPct}% ready`, `Pattern: ${scenario.missingData.pattern}`],
        ['Disrupted Road Segments', String(scenario.disruptedEdgeIds.length), 'Simulated closures / monsoon flooding'],
        ['Ground-Truth Isolation', 'Strictly Enforced', 'Hidden truth used exclusively for evaluation'],
      ],
    });
    y = getLastAutoTableY(doc, y + 30) + 6;
  } else {
    addParagraph('Default geographical model: Raichur District, Karnataka, India (synthetic 32-node road graph and 18 editable synthetic hospital profiles).');
  }

  // --- 3. Research Methodology ---
  addSectionTitle('3. Research Methodology & Mathematical Formulation');
  addParagraph(
    'Classical Graph Routing: Dijkstra and A* (admissible Haversine heuristic) compute shortest travel paths across the road graph, supporting flooded and closed edges. Quantum-compatible optimisation never replaces shortest-path routing; it assigns victims to eligible facilities using those travel costs.'
  );
  addParagraph(
    'Uncertainty-Aware Cost: C(i,j) = T_resp + T_travel(i,j) + D_prep(j) + P_fail(i,j) * (D_ref(j) + T_sec(j,b*)) + lambda_u * U(i,j). Joint failure probability avoids double-counting delays. Unknown capabilities use a conservative uncalibrated research prior (default 0.35) and are never equated to available.'
  );
  addParagraph(
    'QUBO Formulation: Binary variables x(i,j) (eligible pairs only) plus explicit unresolved variable x(i,U) and binary slack variables s(j,k) enforcing capacity sum_i x(i,j) <= C_j without penalising unused capacity. Method E executes classical simulated annealing on CPU with Metropolis acceptance and exact binary slack synchronization — NOT on quantum hardware.'
  );

  // --- 4. Algorithm Comparison ---
  if (benchmarks.length > 0) {
    addSectionTitle('4. Algorithm Comparison (Identical Problem Instance)');
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'striped',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.4 },
      bodyStyles: { fontSize: 7.3, textColor: [30, 41, 59] },
      head: [['Algorithm', 'Mean (m)', 'Penal.* (m)', 'Max Wait', '2° Trans', 'Unres.', 'Cap Viol', 'Feasible', 'Time (ms)']],
      body: benchmarks.map((r) => [
        r.algorithmName,
        r.meanTreatmentAccessMin.toFixed(1),
        r.meanPenalisedAccessMin.toFixed(1),
        r.maxWaitTimeMin.toFixed(1),
        `${r.secondaryTransferCount} (${r.secondaryTransferRate}%)`,
        `${r.unresolvedCount} (${r.unresolvedRate}%)`,
        String(r.feasibility.capacityViolations),
        r.feasibility.isFeasible ? 'Yes' : 'No',
        r.runtimeMs.toFixed(2),
      ]),
    });
    y = getLastAutoTableY(doc, y + 30) + 2;
    addParagraph('*Penalised mean includes unresolved cases at the configured unresolved penalty (180 min-eq) so abstentions are never silently excluded.', 7.8, [100, 116, 139]);
  }

  // --- 5. Patient Allocation Analysis ---
  if (scenario && (qubo || flow || nearest)) {
    const primary = qubo ?? flow ?? nearest!;
    addSectionTitle(`5. Patient Allocation Sample (${primary.shortName})`);
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.5 },
      bodyStyles: { fontSize: 7.2, textColor: [30, 41, 59] },
      head: [['Victim', 'Assigned Facility', 'Status', 'Ambulance', 'Actual Access (m)', '2° Transfer']],
      body: primary.assignments.slice(0, 14).map((a) => {
        const oc = primary.outcomes.find((o) => o.patientId === a.patientId);
        return [
          a.patientId,
          a.hospitalId ?? 'UNRESOLVED',
          a.status.replace('_', '-'),
          a.ambulanceId ?? 'None',
          oc ? oc.actualTreatmentAccessMin.toFixed(1) : '—',
          oc?.triggeredSecondaryTransfer ? 'Yes' : 'No',
        ];
      }),
    });
    y = getLastAutoTableY(doc, y + 30) + 6;
  }

  // --- 6. Hospital Capacity Utilisation & Constraint Violations ---
  if (scenario && (qubo || flow || nearest)) {
    addSectionTitle('6. Hospital Capacity Utilisation & Constraint Audit');
    const hospBody = scenario.observedHospitals.map((h) => [
      `${h.id} · ${h.shortName}`,
      h.traumaLevel,
      String(h.simulatedCapacity),
      String(nearest?.hospitalLoadAfter[h.id] ?? 0),
      String(flow?.hospitalLoadAfter[h.id] ?? 0),
      String(qubo?.hospitalLoadAfter[h.id] ?? 0),
      h.readinessState,
    ]);
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.4 },
      bodyStyles: { fontSize: 7.2, textColor: [30, 41, 59] },
      head: [['Facility (Synthetic)', 'Level', 'Capacity', 'Nearest Load', 'Flow Load', 'QUBO-SA Load', 'Observed Ready']],
      body: hospBody,
    });
    y = getLastAutoTableY(doc, y + 30) + 4;
    if (nearest && nearest.feasibility.overloadedHospitals.length > 0) {
      addParagraph(
        `Constraint violations detected in Baseline A (Nearest): ${nearest.feasibility.overloadedHospitals
          .map((o) => `${o.hospitalName} (${o.assigned}/${o.capacity})`)
          .join(', ')}.`,
        8.2,
        [185, 28, 28]
      );
    }
  }

  // --- 7. Optimisation Convergence ---
  if (qubo?.saDetails && qubo.quboStats) {
    addSectionTitle('7. QUBO Formulation & Annealing Convergence');
    const sa = qubo.saDetails;
    const conv = sa.convergence;
    const startE = conv[0]?.currentEnergy ?? sa.bestEnergy;
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: [88, 28, 135], textColor: 255, fontSize: 7.8 },
      bodyStyles: { fontSize: 7.6, textColor: [30, 41, 59] },
      head: [['Metric', 'Computed Value']],
      body: [
        ['QUBO Variables / Slack Vars', `${qubo.quboStats.variables} total / ${qubo.quboStats.slackVars} slack`],
        ['Pruned Ineligible Pairs', String(qubo.quboStats.prunedIneligible)],
        ['Penalty Weights (Assign / Capacity)', `${qubo.quboStats.penaltyAssign} / ${qubo.quboStats.penaltyCapacity}`],
        ['Total Annealing Iterations', String(sa.totalIterations)],
        ['Accepted / Rejected Transitions', `${sa.acceptedTotal} / ${sa.rejectedTotal}`],
        ['Energy Trajectory (Start → Best)', `${startE.toFixed(2)} → ${(sa.bestFeasibleEnergy ?? sa.bestEnergy).toFixed(2)}`],
        ['Feasible Solution Found', sa.foundFeasible ? 'Yes (verified against hard constraints)' : 'No'],
        ['Execution Environment', 'Classical CPU simulated annealing (not quantum hardware)'],
      ],
    });
    y = getLastAutoTableY(doc, y + 30) + 6;
  }

  // --- 8. Statistical Analysis (Monte Carlo) ---
  if (monteCarlo) {
    addSectionTitle(`8. Monte Carlo Statistical Analysis (${monteCarlo.completedRuns} Paired Runs)`);
    addParagraph(
      `Seed: ${monteCarlo.config.seed} | Missing data: ${monteCarlo.config.missingDataPct}% (${monteCarlo.config.pattern}) | Road failures: ${monteCarlo.config.roadFailurePct}% | Victims: ${monteCarlo.config.victimCount} | Hospitals: ${monteCarlo.config.hospitalCount} | Elapsed: ${monteCarlo.totalElapsedMs} ms.`
    );
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'striped',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.2 },
      bodyStyles: { fontSize: 7.0, textColor: [30, 41, 59] },
      head: [['Algorithm', 'Mean ± SD', '95% CI', 'Median (IQR)', 'P90 / P95', '2° Trans %', 'Unres %', 'Viol Freq %']],
      body: monteCarlo.stats.map((s) => [
        s.algorithmName,
        `${s.penalisedAccessTime.mean} ± ${s.penalisedAccessTime.stdDev}`,
        `[${s.penalisedAccessTime.ci95Low}, ${s.penalisedAccessTime.ci95High}]`,
        `${s.penalisedAccessTime.median} (${s.penalisedAccessTime.iqr})`,
        `${s.penalisedAccessTime.p90} / ${s.penalisedAccessTime.p95}`,
        `${s.secondaryTransferRate.mean}%`,
        `${s.unresolvedRate.mean}%`,
        `${s.capacityViolationFreq}%`,
      ]),
    });
    y = getLastAutoTableY(doc, y + 30) + 6;
  }

  // --- 9. Uncertainty, Resilience, Limitations & Conclusions ---
  addSectionTitle('9. Uncertainty Resilience, Limitations & Conclusions');
  addParagraph(
    'Resilience Findings: Explicitly modelling unknown capabilities as conservative priors and permitting explicit abstention (unresolved/escalation) prevents blind routing to unverified clinics during communication disruptions or missing hospital feeds. All core routing, optimisation, statistical, and PDF export functions execute completely offline with zero external API dependencies.'
  );
  addParagraph(
    'Limitations: (1) No quantum computational advantage is claimed; classical Min-Cost Flow solves linearised subproblems deterministically and typically faster than simulated annealing. (2) Synthetic hospital profiles and uncalibrated priors do not reflect real-time operational readiness. (3) Real-world deployment requires emergency service partnerships, verified data feeds, clinical validation, privacy review, and regulatory approvals. (4) Unverified placeholder citations are intentionally omitted.'
  );

  // Page footers
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `TraumaRoute Q — Powered by GenAI Pioneer | Research Prototype (Not for Clinical Dispatch) | Page ${i} of ${pageCount}`,
      margin,
      doc.internal.pageSize.getHeight() - 7
    );
  }

  doc.save(filename);
}
