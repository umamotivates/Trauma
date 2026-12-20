import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileDown,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  executeMonteCarloBatch,
  runAllBenchmarksOnScenario,
} from '../engines/MonteCarloEngine';
import { generateResearchReportPDF } from '../engines/PdfReportEngine';
import { benchmarkResultsToCSV, triggerFileDownload } from '../engines/ResearchReportEngine';
import { generateScenario } from '../engines/ScenarioGenerator';
import { DEFAULT_SA_PARAMS, solveWithQUBOSA } from '../engines/SimulatedAnnealingSolver';
import { DEFAULT_UNCERTAINTY_PARAMS } from '../engines/UncertaintyModel';
import { HospitalProfile, MonteCarloResult, RoadNetwork } from '../engines/types';
import { playSubtleTone, speakNarration, stopNarration } from '../services/audio';

interface PresentationModeProps {
  network: RoadNetwork;
  hospitals: HospitalProfile[];
  onExit: () => void;
}

const SCENES = [
  {
    title: 'Scene 1 — The Existing Problem',
    kicker: 'Rural Highway Crash · Nearest ≠ Capable',
    narration:
      'In rural Raichur, routing an unidentified head-trauma victim strictly to the nearest clinic can trigger a costly secondary transfer when CT and neurosurgical facilities are absent.',
  },
  {
    title: 'Scene 2 — Uncertainty-Aware Navigation',
    kicker: 'No Registration · No QR · Probabilistic Cost',
    narration:
      'TraumaRoute Q evaluates travel time, preparation delay, joint non-readiness probability, and uncertainty exposure without requiring citizen registration or live hospital APIs.',
  },
  {
    title: 'Scene 3 — Multiple Simultaneous Accidents',
    kicker: '20 Victims · 10 Hospitals · 10 Ambulances',
    narration:
      'When simultaneous crashes hit Raichur, Manvi, and Hutti, limited surgical capacity turns routing into a coupled combinatorial allocation problem.',
  },
  {
    title: 'Scene 4 — Conventional Allocation Failure',
    kicker: 'Live Baseline Execution',
    narration:
      'Running conventional nearest-hospital allocation on this identical scenario exposes real capacity overloads and secondary transfer delays computed live in the browser.',
  },
  {
    title: 'Scene 5 — Quantum-Inspired Optimisation',
    kicker: 'QUBO + Classical Simulated Annealing',
    narration:
      'We construct a QUBO formulation with binary slack variables for capacity and run classical simulated annealing. Notice unused hospital capacity is never penalised.',
  },
  {
    title: 'Scene 6 — Infrastructure Failure (60% Missing)',
    kicker: 'Degraded Observations · Road Closures',
    narration:
      'We mask 60 percent of hospital readiness records and introduce road disruptions while isolating hidden ground truth strictly for evaluation.',
  },
  {
    title: 'Scene 7 — Scientific Benchmarking',
    kicker: 'Reproducible Paired Comparisons',
    narration:
      'We run paired Monte Carlo experiments across identical seeds and report exact means, intervals, and unresolved rates without hiding when classical solvers win.',
  },
  {
    title: 'Scene 8 — Research Conclusion',
    kicker: 'Honest Scientific Summary',
    narration:
      'Uncertainty-aware optimization strongly reduces secondary transfers over nearest-hospital heuristics, while classical Min-Cost Flow remains highly competitive on linearised objectives.',
  },
];

export const PresentationMode: React.FC<PresentationModeProps> = ({
  network,
  hospitals,
  onExit,
}) => {
  const [sceneIdx, setSceneIdx] = useState(0);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [mcResult, setMcResult] = useState<MonteCarloResult | null>(null);
  const [runningMc, setRunningMc] = useState(false);

  // Live compute every scene from actual engines
  const singleScene = useMemo(() => {
    return generateScenario({
      preset: 'single_rural_accident',
      seed: 101,
      victimCount: 1,
      hospitalCount: 10,
      ambulanceCount: 2,
      baseHospitals: hospitals,
      baseNetwork: network,
      missingData: { missingCapabilityPct: 15, missingReadinessPct: 10 },
    });
  }, [hospitals, network]);

  const singleRes = useMemo(
    () =>
      runAllBenchmarksOnScenario(
        singleScene,
        ['nearest_hospital', 'nearest_eligible', 'greedy_uncertainty'],
        DEFAULT_UNCERTAINTY_PARAMS
      ),
    [singleScene]
  );

  const mciScene = useMemo(() => {
    return generateScenario({
      preset: 'multiple_simultaneous',
      seed: 2026,
      victimCount: 20,
      hospitalCount: 10,
      ambulanceCount: 10,
      baseHospitals: hospitals,
      baseNetwork: network,
      missingData: { missingCapabilityPct: 20, missingReadinessPct: 15 },
    });
  }, [hospitals, network]);

  const mciBench = useMemo(
    () =>
      runAllBenchmarksOnScenario(
        mciScene,
        ['nearest_hospital', 'nearest_eligible', 'greedy_uncertainty', 'classical_min_cost_flow', 'qubo_sa'],
        DEFAULT_UNCERTAINTY_PARAMS,
        { iterationsPerRestart: 1400, restarts: 3, seed: 2026 }
      ),
    [mciScene]
  );

  const mciQuboPack = useMemo(
    () => solveWithQUBOSA(mciScene, DEFAULT_UNCERTAINTY_PARAMS, { ...DEFAULT_SA_PARAMS, iterationsPerRestart: 1400, restarts: 3, seed: 2026 }),
    [mciScene]
  );

  const stressedScene = useMemo(() => {
    return generateScenario({
      preset: 'multiple_simultaneous',
      seed: 2026,
      victimCount: 20,
      hospitalCount: 10,
      ambulanceCount: 10,
      baseHospitals: hospitals,
      baseNetwork: network,
      missingData: { missingCapabilityPct: 60, missingReadinessPct: 60, roadFailurePct: 25, pattern: 'clustered' },
    });
  }, [hospitals, network]);

  const stressedBench = useMemo(
    () =>
      runAllBenchmarksOnScenario(
        stressedScene,
        ['nearest_hospital', 'classical_min_cost_flow', 'qubo_sa'],
        DEFAULT_UNCERTAINTY_PARAMS,
        { iterationsPerRestart: 1000, restarts: 2, seed: 2026 }
      ),
    [stressedScene]
  );

  // Trigger audio narration on scene transition if user opted in
  useEffect(() => {
    if (audioEnabled) {
      playSubtleTone(480 + sceneIdx * 30, 110, true);
      speakNarration(SCENES[sceneIdx].narration, true);
    } else {
      stopNarration();
    }
    return () => stopNarration();
  }, [sceneIdx, audioEnabled]);

  const runLiveMonteCarlo = () => {
    setRunningMc(true);
    setTimeout(() => {
      const res = executeMonteCarloBatch({
        numRuns: 100,
        seed: 2026,
        victimCount: 12,
        hospitalCount: 8,
        ambulanceCount: 6,
        missingDataPct: 30,
        roadFailurePct: 10,
        pattern: 'random',
        preset: 'multiple_simultaneous',
        algorithms: ['nearest_hospital', 'nearest_eligible', 'greedy_uncertainty', 'classical_min_cost_flow', 'qubo_sa'],
        unresolvedPenaltyMin: 180,
        saIterations: 420,
        saRestarts: 2,
      });
      setMcResult(res);
      setRunningMc(false);
    }, 30);
  };

  const scene = SCENES[sceneIdx];

  return (
    <div className="fixed inset-0 z-[1000] bg-[#070B14] text-slate-100 flex flex-col overflow-hidden">
      {/* Top Bar */}
      <div className="flex items-center justify-between px-6 py-3.5 border-b border-slate-800 bg-[#0C1220]">
        <div className="flex items-center gap-3 text-xs">
          <span className="font-display font-semibold text-white text-sm tracking-tight">TRAUMAROUTE Q</span>
          <span className="text-slate-600">·</span>
          <span className="text-cyan-400 font-mono">Scene {sceneIdx + 1} / {SCENES.length}</span>
          <span className="hidden sm:inline text-slate-500">· Live Computed Demo (No Pre-Scripted Outcomes)</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAudioEnabled((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded text-xs cursor-pointer"
          >
            {audioEnabled ? <Volume2 className="w-3.5 h-3.5 text-cyan-400" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
            {audioEnabled ? 'Narration On' : 'Muted'}
          </button>
          <button
            type="button"
            onClick={() => {
              stopNarration();
              onExit();
            }}
            className="flex items-center gap-1 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded text-xs cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> Exit
          </button>
        </div>
      </div>

      {/* Main Content Stage */}
      <div className="flex-1 overflow-y-auto px-6 py-8 max-w-5xl w-full mx-auto space-y-6">
        <div className="space-y-1">
          <div className="text-xs font-mono text-violet-400">{scene.kicker}</div>
          <h2 className="text-3xl sm:text-4xl font-semibold text-white">{scene.title}</h2>
          <p className="text-sm sm:text-base text-slate-300 max-w-3xl leading-relaxed">{scene.narration}</p>
        </div>

        {/* Scene-specific live computed visual */}
        {sceneIdx === 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 bg-[#0C1220] border border-rose-500/40 rounded-lg">
              <div className="text-xs font-mono text-rose-400">Conventional Nearest Hospital (Baseline A)</div>
              <div className="text-3xl font-mono font-semibold text-white mt-2 tabular-nums">
                {singleRes[0].meanPenalisedAccessMin} min
              </div>
              <div className="text-xs text-slate-400 mt-1">
                Secondary transfer triggered: {singleRes[0].secondaryTransferCount > 0 ? 'YES' : 'NO'} · Assigned:{' '}
                {singleRes[0].assignments[0]?.hospitalId ?? 'Unresolved'}
              </div>
            </div>
            <div className="p-5 bg-[#0C1220] border border-slate-800 rounded-lg text-xs text-slate-300 space-y-2 leading-relaxed">
              <div className="font-semibold text-white">Why this happens in rural India</div>
              <p>Nearest PHCs/CHCs provide essential stabilisation but often lack CT imaging, blood banks, or neurosurgery. Unverified transport leads to avoidable inter-hospital transfers.</p>
            </div>
          </div>
        )}

        {sceneIdx === 1 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {singleRes.map((r) => (
              <div key={r.algorithmId} className="p-5 bg-[#0C1220] border border-slate-800 rounded-lg">
                <div className="text-xs text-slate-400">{r.shortName}</div>
                <div className="text-2xl font-mono font-semibold text-cyan-300 mt-1 tabular-nums">
                  {r.meanPenalisedAccessMin} min
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  Target: {r.assignments[0]?.hospitalId ?? 'Unresolved'} · 2° Transfer: {r.secondaryTransferCount > 0 ? 'Yes' : 'No'}
                </div>
              </div>
            ))}
          </div>
        )}

        {sceneIdx === 2 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 bg-[#0C1220] border border-slate-800 rounded-lg">
              <div className="text-xs text-slate-400">Simulated Victims</div>
              <div className="text-4xl font-mono font-semibold text-rose-400 mt-1 tabular-nums">{mciScene.patients.length}</div>
              <div className="text-xs text-slate-400 mt-1">{mciScene.incidents.length} simultaneous incident clusters</div>
            </div>
            <div className="p-5 bg-[#0C1220] border border-slate-800 rounded-lg">
              <div className="text-xs text-slate-400">Hospitals in Scope</div>
              <div className="text-4xl font-mono font-semibold text-cyan-400 mt-1 tabular-nums">{mciScene.observedHospitals.length}</div>
              <div className="text-xs text-slate-400 mt-1">Mixed Level-I/II/III, CHC &amp; PHC</div>
            </div>
            <div className="p-5 bg-[#0C1220] border border-slate-800 rounded-lg">
              <div className="text-xs text-slate-400">Raw Assignment Space</div>
              <div className="text-2xl font-mono font-semibold text-violet-300 mt-2 tabular-nums">10²⁰</div>
              <div className="text-xs text-slate-400 mt-1">Unconstrained H^N possibilities</div>
            </div>
          </div>
        )}

        {sceneIdx === 3 && (
          <div className="p-5 bg-[#0C1220] border border-slate-800 rounded-lg h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={mciBench.slice(0, 3).map((r) => ({
                  shortName: r.shortName,
                  penalised: r.meanPenalisedAccessMin,
                  violations: r.feasibility.capacityViolations,
                  transfers: r.secondaryTransferCount,
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="shortName" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#1E293B', fontSize: 11 }} />
                <Legend />
                <Bar dataKey="penalised" name="Penalised Access (min)" fill="#EF4444" />
                <Bar dataKey="violations" name="Capacity Violations" fill="#F59E0B" />
                <Bar dataKey="transfers" name="2° Transfers" fill="#8B5CF6" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {sceneIdx === 4 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4 p-4 bg-[#0C1220] border border-slate-800 rounded-lg space-y-2 text-xs font-mono tabular-nums">
              <div className="font-sans font-semibold text-white text-sm mb-2">Live QUBO Telemetry</div>
              <div className="flex justify-between"><span className="text-slate-400">Variables:</span><span className="text-white">{mciQuboPack.qubo.variables.length}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Slack vars:</span><span className="text-violet-300">{mciQuboPack.qubo.numSlackVars}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Pruned pairs:</span><span className="text-emerald-400">{mciQuboPack.qubo.numPrunedIneligible}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Best Energy:</span><span className="text-cyan-300">{mciQuboPack.saResult.bestFeasibleEnergy ?? mciQuboPack.saResult.bestEnergy}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Feasible:</span><span className={mciQuboPack.benchmark.feasibility.isFeasible ? 'text-emerald-400' : 'text-rose-400'}>{mciQuboPack.benchmark.feasibility.isFeasible ? 'Yes' : 'No'}</span></div>
            </div>
            <div className="lg:col-span-8 p-4 bg-[#0C1220] border border-slate-800 rounded-lg h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={mciQuboPack.saResult.convergence}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="iteration" stroke="#94A3B8" fontSize={10} />
                  <YAxis stroke="#94A3B8" fontSize={10} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#1E293B', fontSize: 11 }} />
                  <Line type="monotone" dataKey="bestEnergy" name="Best QUBO Energy" stroke="#8B5CF6" dot={false} strokeWidth={2.5} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {sceneIdx === 5 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {stressedBench.map((r) => (
              <div key={r.algorithmId} className="p-5 bg-[#0C1220] border border-slate-800 rounded-lg">
                <div className="text-xs text-slate-400">{r.shortName} (60% missing)</div>
                <div className="text-2xl font-mono font-semibold text-white mt-1 tabular-nums">
                  {r.meanPenalisedAccessMin} min
                </div>
                <div className="text-xs text-slate-400 mt-1 font-mono">
                  Unsuitable: {r.unsuitableTruthRate}% · Unresolved: {r.unresolvedRate}% · Viol: {r.feasibility.capacityViolations}
                </div>
              </div>
            ))}
          </div>
        )}

        {sceneIdx === 6 && (
          <div className="space-y-4">
            {!mcResult ? (
              <div className="p-8 bg-[#0C1220] border border-slate-800 rounded-lg text-center space-y-3">
                <p className="text-xs text-slate-400">Execute 100 live paired Monte Carlo simulations right now (reproducible seed 2026).</p>
                <button
                  type="button"
                  disabled={runningMc}
                  onClick={runLiveMonteCarlo}
                  className="px-5 py-2.5 bg-cyan-600 hover:bg-cyan-500 rounded-md text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                >
                  {runningMc ? 'Running 100 Simulations...' : 'Run Live Paired Benchmark'}
                </button>
              </div>
            ) : (
              <div className="p-5 bg-[#0C1220] border border-slate-800 rounded-lg h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={mcResult.stats.map((s) => ({ name: s.algorithmName.split('—')[1]?.trim(), mean: s.penalisedAccessTime.mean, p95: s.penalisedAccessTime.p95 }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis dataKey="name" stroke="#94A3B8" fontSize={10} />
                    <YAxis stroke="#94A3B8" fontSize={10} />
                    <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#1E293B', fontSize: 11 }} />
                    <Legend />
                    <Bar dataKey="mean" name="Mean Penalised (min)" fill="#06B6D4" />
                    <Bar dataKey="p95" name="P95 (min)" fill="#8B5CF6" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {sceneIdx === 7 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
            <div className="p-5 bg-[#0C1220] border border-slate-800 rounded-lg space-y-2">
              <div className="text-sm font-semibold text-emerald-400">Where Uncertainty-Aware &amp; QUBO Formulations Help</div>
              <p className="text-slate-300">
                Explicitly separating unknown vs unavailable capabilities prevents reckless routing to unverified clinics, reducing avoidable secondary transfers compared to Nearest-Hospital baselines.
                QUBO formulations provide a unified, quantum-compatible constraint representation.
              </p>
            </div>
            <div className="p-5 bg-[#0C1220] border border-slate-800 rounded-lg space-y-2">
              <div className="text-sm font-semibold text-amber-400">Where Classical Solvers Perform Better</div>
              <p className="text-slate-300">
                On linearised assignment objectives without inter-patient quadratic terms, exact Classical Min-Cost Flow guarantees the global optimum deterministically in milliseconds — often matching or beating simulated annealing.
              </p>
            </div>
            <div className="md:col-span-2 p-4 bg-[#0C1220] border border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-4 text-slate-400">
              <div className="max-w-xl">
                <strong className="text-white">Next Research Steps:</strong> Real-world deployment requires verified hospital registries, clinical validation with emergency physicians, privacy assessments, and testing quadratic multi-resource formulations on real quantum hardware via our Qiskit &amp; D-Wave exports.
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => generateResearchReportPDF(mciScene, mciBench, mcResult, 'TraumaRoute_Q_Jury_Report.pdf')}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-cyan-600 hover:bg-cyan-500 rounded-md text-xs font-medium text-white cursor-pointer whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5" /> Download PDF Report
                </button>
                <button
                  type="button"
                  onClick={() => triggerFileDownload('traumaroute_q_jury_results.csv', benchmarkResultsToCSV(mciBench), 'text/csv')}
                  className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Stepper Controls */}
      <div className="flex items-center justify-between px-6 py-4 border-t border-slate-800 bg-[#0C1220]">
        <button
          type="button"
          disabled={sceneIdx === 0}
          onClick={() => setSceneIdx((i) => Math.max(0, i - 1))}
          className="flex items-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded text-xs font-medium disabled:opacity-40 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" /> Previous
        </button>

        <div className="flex items-center gap-1.5">
          {SCENES.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              onClick={() => setSceneIdx(idx)}
              aria-label={`Go to scene ${idx + 1}`}
              className={`h-2 rounded-full transition-all cursor-pointer ${
                idx === sceneIdx ? 'w-6 bg-cyan-400' : 'w-2 bg-slate-700 hover:bg-slate-500'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          disabled={sceneIdx === SCENES.length - 1}
          onClick={() => setSceneIdx((i) => Math.min(SCENES.length - 1, i + 1))}
          className="flex items-center gap-1.5 px-4 py-2 bg-cyan-600 hover:bg-cyan-500 rounded text-xs font-medium text-white disabled:opacity-40 cursor-pointer"
        >
          Next <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
