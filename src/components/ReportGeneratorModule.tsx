import React, { useMemo, useState } from 'react';
import { Download, FileDown, Printer } from 'lucide-react';
import { generateResearchReportPDF } from '../engines/PdfReportEngine';
import {
  benchmarkResultsToCSV,
  generateMarkdownReport,
  generatePythonBenchmarkScript,
  monteCarloStatsToCSV,
  triggerFileDownload,
} from '../engines/ResearchReportEngine';
import { AllocationBenchmarkResult, MonteCarloResult, ScenarioData } from '../engines/types';

interface ReportGeneratorModuleProps {
  latestScenario: ScenarioData | null;
  latestBenchmarks: AllocationBenchmarkResult[];
  monteCarlo: MonteCarloResult | null;
}

export const ReportGeneratorModule: React.FC<ReportGeneratorModuleProps> = ({
  latestScenario,
  latestBenchmarks,
  monteCarlo,
}) => {
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  const markdown = useMemo(
    () => generateMarkdownReport(latestScenario, latestBenchmarks, monteCarlo),
    [latestScenario, latestBenchmarks, monteCarlo]
  );

  const handleDownloadPDF = () => {
    try {
      generateResearchReportPDF(latestScenario, latestBenchmarks, monteCarlo);
      setPdfNotice('PDF research report generated locally via jsPDF (zero external APIs used).');
    } catch (err) {
      setPdfNotice(`PDF export error: ${err instanceof Error ? err.message : 'Unable to generate PDF.'}`);
    }
  };

  const exportConfigJSON = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      notice: 'Research prototype export — synthetic unverified hospital data.',
      scenario: latestScenario
        ? {
            id: latestScenario.id,
            name: latestScenario.name,
            seed: latestScenario.seed,
            missingData: latestScenario.missingData,
            victims: latestScenario.patients.length,
            hospitals: latestScenario.observedHospitals.length,
            ambulances: latestScenario.ambulances.length,
          }
        : null,
      singleBenchmarks: latestBenchmarks,
      monteCarloSummary: monteCarlo?.stats ?? null,
    };
    triggerFileDownload('traumaroute_q_experiment.json', JSON.stringify(payload, null, 2), 'application/json');
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="text-xs font-mono text-emerald-400 mb-1">API-INDEPENDENT REPORT GENERATOR</div>
          <h2 className="text-2xl font-semibold text-white">Research Report Generator</h2>
          <p className="text-sm text-slate-400 mt-1">
            All sections, tables, and downloadable PDF / CSV / JSON exports are generated deterministically
            in the browser from actual computed results — zero external APIs required.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPDF}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-cyan-600 hover:bg-cyan-500 rounded-md text-xs font-medium text-white cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" /> Download PDF Report
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" /> Print View
          </button>
          <button
            type="button"
            onClick={() => triggerFileDownload('traumaroute_q_report.md', markdown, 'text/markdown')}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Markdown
          </button>
          <button
            type="button"
            onClick={exportConfigJSON}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> JSON Config
          </button>
          {latestBenchmarks.length > 0 && (
            <button
              type="button"
              onClick={() =>
                triggerFileDownload('traumaroute_q_scenario_results.csv', benchmarkResultsToCSV(latestBenchmarks), 'text/csv')
              }
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> Scenario CSV
            </button>
          )}
          {monteCarlo && (
            <button
              type="button"
              onClick={() =>
                triggerFileDownload('traumaroute_q_montecarlo.csv', monteCarloStatsToCSV(monteCarlo), 'text/csv')
              }
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> Monte Carlo CSV
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              triggerFileDownload('traumaroute_q_benchmark.py', generatePythonBenchmarkScript(), 'text/x-python')
            }
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Python Script
          </button>
        </div>
      </div>

      {pdfNotice && (
        <div className="no-print px-3.5 py-2 bg-emerald-500/10 border border-emerald-500/35 rounded-md text-xs text-emerald-200">
          {pdfNotice}
        </div>
      )}

      {/* Printable Report Sheet */}
      <article className="print-report max-w-4xl mx-auto p-6 sm:p-8 bg-[#0C1220] border border-slate-800 rounded-lg space-y-6 text-sm leading-relaxed text-slate-300">
        <header className="border-b border-slate-800 pb-4">
          <div className="text-xs font-mono text-cyan-400">IIT MADRAS ROAD SAFETY HACKATHON · POWERED BY GENAI PIONEER</div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white mt-1">
            TraumaRoute Q: Hybrid Classical–Quantum-Inspired Emergency Navigation and Resource Optimisation
          </h1>
          <p className="text-xs text-slate-400 mt-2">
            Beyond the Nearest Hospital — Towards the Right Treatment, at the Right Time. · Generated {new Date().toISOString().slice(0, 10)}
          </p>
        </header>

        <div className="p-3 bg-amber-500/10 border border-amber-500/35 rounded text-xs text-amber-200">
          <strong>Scientific Integrity Notice:</strong> RESEARCH PROTOTYPE — NOT FOR REAL-WORLD CLINICAL OR EMERGENCY DISPATCH DECISIONS.
          All hospital capabilities, readiness probabilities, and disaster scenarios are synthetic and unverified.
        </div>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-white">1. Abstract &amp; Executive Summary</h2>
          <p>
            Rural emergency response in India cannot depend universally on citizen accounts, patient QR codes, live hospital bed APIs, or crowdsourced reports.
            Transporting severely injured victims to the nearest facility regardless of capability risks avoidable secondary transfers.
            TraumaRoute Q investigates whether uncertainty-aware objective functions, classical constrained optimisation (Min-Cost Flow), and classical simulated annealing over a QUBO formulation improve treatment accessibility under incomplete information — operating 100% locally with zero API key requirements.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-white">2. Mathematical Methodology</h2>
          <div className="p-3 bg-[#070B14] border border-slate-800 rounded font-mono text-xs text-cyan-200 space-y-1.5 overflow-x-auto">
            <div>C(i, j) = T_resp + T_travel(i, j) + D_prep(j) + P_fail(i, j) · (D_ref(j) + T_sec(j, b*)) + λᵤ · U(i, j)</div>
            <div>E(z) = Σ c(i,j)x(i,j) + P_unres Σ x(i,U) + P_assign Σ (Σx(i,·) − 1)² + P_cap Σ (Σx(·,j) + Σw·s(j,k) − C_j)²</div>
          </div>
          <p className="text-xs text-slate-400">
            Unknown capability states use a conservative uncalibrated prior (never equated to available). Binary slack encoding ensures unused hospital capacity is never penalised.
            Simulated annealing runs classically on CPU using Metropolis acceptance and does not claim quantum hardware execution.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-white">3. Computed Single-Scenario Benchmarks</h2>
          {latestScenario && latestBenchmarks.length > 0 ? (
            <div className="overflow-x-auto">
              <p className="text-xs text-slate-400 mb-2">
                {latestScenario.name} · Seed {latestScenario.seed} · {latestScenario.patients.length} victims · {latestScenario.observedHospitals.length} hospitals · {latestScenario.missingData.missingCapabilityPct}% missing capabilities
              </p>
              <table className="w-full text-xs font-mono tabular-nums border border-slate-800">
                <thead className="bg-[#070B14] text-slate-400">
                  <tr>
                    <th className="text-left p-2 font-sans">Algorithm</th>
                    <th className="text-right p-2">Mean</th>
                    <th className="text-right p-2">Penalised</th>
                    <th className="text-right p-2">2° Trans %</th>
                    <th className="text-right p-2">Unres %</th>
                    <th className="text-right p-2">Violations</th>
                    <th className="text-right p-2">Time (ms)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {latestBenchmarks.map((r) => (
                    <tr key={r.algorithmId}>
                      <td className="p-2 font-sans text-slate-200">{r.algorithmName}</td>
                      <td className="p-2 text-right">{r.meanTreatmentAccessMin}</td>
                      <td className="p-2 text-right text-white">{r.meanPenalisedAccessMin}</td>
                      <td className="p-2 text-right">{r.secondaryTransferRate}%</td>
                      <td className="p-2 text-right">{r.unresolvedRate}%</td>
                      <td className="p-2 text-right">{r.feasibility.capacityViolations}</td>
                      <td className="p-2 text-right">{r.runtimeMs}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-500">No scenario benchmark saved yet. Run Mode 2 and click &ldquo;Recompute &amp; Save to Report&rdquo;.</p>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-white">4. Monte Carlo Statistical Summary</h2>
          {monteCarlo ? (
            <div className="overflow-x-auto">
              <p className="text-xs text-slate-400 mb-2">
                {monteCarlo.completedRuns} paired runs · Seed {monteCarlo.config.seed} · Missing data {monteCarlo.config.missingDataPct}% ({monteCarlo.config.pattern})
              </p>
              <table className="w-full text-xs font-mono tabular-nums border border-slate-800">
                <thead className="bg-[#070B14] text-slate-400">
                  <tr>
                    <th className="text-left p-2 font-sans">Algorithm</th>
                    <th className="text-right p-2">Penalised Mean ± SD</th>
                    <th className="text-right p-2">95% CI</th>
                    <th className="text-right p-2">Median (IQR)</th>
                    <th className="text-right p-2">Unres %</th>
                    <th className="text-right p-2">Cap. Viol %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {monteCarlo.stats.map((s) => (
                    <tr key={s.algorithmId}>
                      <td className="p-2 font-sans text-slate-200">{s.algorithmName}</td>
                      <td className="p-2 text-right">{s.penalisedAccessTime.mean} ± {s.penalisedAccessTime.stdDev}</td>
                      <td className="p-2 text-right">[{s.penalisedAccessTime.ci95Low}, {s.penalisedAccessTime.ci95High}]</td>
                      <td className="p-2 text-right">{s.penalisedAccessTime.median} ({s.penalisedAccessTime.iqr})</td>
                      <td className="p-2 text-right">{s.unresolvedRate.mean}%</td>
                      <td className="p-2 text-right">{s.capacityViolationFreq}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-500">No Monte Carlo batch executed yet. Run a 100–10,000 simulation batch in the Monte Carlo module.</p>
          )}
        </section>

        <section className="space-y-2 border-t border-slate-800 pt-4">
          <h2 className="text-lg font-semibold text-white">5. Limitations, Citations &amp; Validation Requirements</h2>
          <ul className="list-disc pl-5 space-y-1 text-xs text-slate-400">
            <li>No quantum computational advantage is claimed; exact classical Min-Cost Flow solves linearised subproblems deterministically.</li>
            <li>Readiness probabilities and synthetic delays require empirical calibration with real emergency service registries.</li>
            <li>Real deployment requires clinical validation, emergency service integration, privacy review, and regulatory approval.</li>
            <li>Citations: Placeholder unverified citations are intentionally omitted per integrity policy. Add verified peer-reviewed references prior to formal submission.</li>
          </ul>
        </section>
      </article>
    </div>
  );
};
