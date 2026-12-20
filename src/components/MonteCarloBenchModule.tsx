import React, { useEffect, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, Download, Play, Square, XCircle } from 'lucide-react';
import { executeMonteCarloBatch } from '../engines/MonteCarloEngine';
import { monteCarloStatsToCSV, triggerFileDownload } from '../engines/ResearchReportEngine';
import { runAllSelfTests } from '../engines/SelfTests';
import {
  MonteCarloConfig,
  MonteCarloResult,
  ScenarioPresetType,
  UnitTestResult,
} from '../engines/types';

interface MonteCarloBenchModuleProps {
  monteCarlo: MonteCarloResult | null;
  onResult: (res: MonteCarloResult) => void;
}

export const MonteCarloBenchModule: React.FC<MonteCarloBenchModuleProps> = ({
  monteCarlo,
  onResult,
}) => {
  const [numRuns, setNumRuns] = useState<100 | 1000 | 5000 | 10000>(100);
  const [seed, setSeed] = useState(2026);
  const [victimCount, setVictimCount] = useState(12);
  const [hospitalCount, setHospitalCount] = useState(8);
  const [missingDataPct, setMissingDataPct] = useState(30);
  const [roadFailurePct, setRoadFailurePct] = useState(10);
  const [pattern, setPattern] = useState<'random' | 'clustered'>('random');
  const [preset, setPreset] = useState<ScenarioPresetType>('multiple_simultaneous');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ completed: number; total: number }>({ completed: 0, total: 0 });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selfTests, setSelfTests] = useState<UnitTestResult[] | null>(null);

  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
    };
  }, []);

  const handleStart = () => {
    setErrorMsg(null);
    setRunning(true);
    setProgress({ completed: 0, total: numRuns });

    const config: MonteCarloConfig = {
      numRuns,
      seed,
      victimCount,
      hospitalCount,
      ambulanceCount: Math.max(4, Math.ceil(victimCount / 2)),
      missingDataPct,
      roadFailurePct,
      pattern,
      preset,
      algorithms: [
        'nearest_hospital',
        'nearest_eligible',
        'greedy_uncertainty',
        'classical_min_cost_flow',
        'qubo_sa',
      ],
      unresolvedPenaltyMin: 180,
      saIterations: 650,
      saRestarts: 2,
    };

    try {
      const worker = new Worker(new URL('../workers/monteCarloWorker.ts', import.meta.url), {
        type: 'module',
      });
      workerRef.current = worker;

      worker.onmessage = (e) => {
        const msg = e.data;
        if (msg.type === 'progress') {
          setProgress({ completed: msg.completed, total: msg.total });
        } else if (msg.type === 'complete') {
          onResult(msg.result);
          setRunning(false);
          worker.terminate();
          workerRef.current = null;
        } else if (msg.type === 'error') {
          setErrorMsg(msg.message);
          setRunning(false);
          worker.terminate();
          workerRef.current = null;
        }
      };

      worker.onerror = () => {
        worker.terminate();
        workerRef.current = null;
        // Fallback to synchronous chunk if worker blocked
        try {
          const fallbackRes = executeMonteCarloBatch({ ...config, numRuns: Math.min(config.numRuns, 100) as 100 });
          onResult(fallbackRes);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Simulation failed.');
        } finally {
          setRunning(false);
        }
      };

      worker.postMessage({ type: 'start', config });
    } catch {
      const res = executeMonteCarloBatch({ ...config, numRuns: Math.min(config.numRuns, 100) as 100 });
      onResult(res);
      setRunning(false);
    }
  };

  const handleCancel = () => {
    workerRef.current?.postMessage({ type: 'cancel' });
  };

  const chartData =
    monteCarlo?.stats.map((s) => ({
      name: s.algorithmName.split('—')[1]?.trim() ?? s.algorithmId,
      penalisedMean: s.penalisedAccessTime.mean,
      p95: s.penalisedAccessTime.p95,
      transferRate: s.secondaryTransferRate.mean,
      unresolvedRate: s.unresolvedRate.mean,
    })) ?? [];

  const pct = progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="text-xs font-mono text-cyan-400 mb-1">SCIENTIFIC BENCHMARKING &amp; MONTE CARLO</div>
          <h2 className="text-2xl font-semibold text-white">Monte Carlo Research Simulator</h2>
          <p className="text-sm text-slate-400 mt-1">
            Paired comparisons across identical scenario seeds via Web Worker. Reports mean, median, SD, IQR,
            P90/P95, 95% CIs, and unresolved outcomes separately without favouring any solver.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelfTests(runAllSelfTests())}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
          >
            Run 12 Unit Tests
          </button>
          {monteCarlo && (
            <button
              type="button"
              onClick={() => triggerFileDownload('traumaroute_q_montecarlo.csv', monteCarloStatsToCSV(monteCarlo), 'text/csv')}
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          )}
        </div>
      </div>

      {/* Config Panel */}
      <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <div>
          <label className="block text-slate-400 mb-1">Simulation Count</label>
          <div className="grid grid-cols-4 gap-1">
            {([100, 1000, 5000, 10000] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => setNumRuns(cnt)}
                className={`py-1.5 rounded border font-mono cursor-pointer ${
                  numRuns === cnt ? 'bg-cyan-500/20 border-cyan-500 text-cyan-200' : 'bg-[#070B14] border-slate-700 text-slate-400'
                }`}
              >
                {cnt >= 1000 ? `${cnt / 1000}k` : cnt}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-slate-400 mb-1">Victims ({victimCount})</label>
            <input type="range" min={4} max={24} value={victimCount} onChange={(e) => setVictimCount(Number(e.target.value))} className="w-full" />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Hospitals ({hospitalCount})</label>
            <input type="range" min={4} max={16} value={hospitalCount} onChange={(e) => setHospitalCount(Number(e.target.value))} className="w-full" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-slate-400 mb-1">Missing ({missingDataPct}%)</label>
            <input type="range" min={0} max={90} step={5} value={missingDataPct} onChange={(e) => setMissingDataPct(Number(e.target.value))} className="w-full" />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Road Fail ({roadFailurePct}%)</label>
            <input type="range" min={0} max={50} step={5} value={roadFailurePct} onChange={(e) => setRoadFailurePct(Number(e.target.value))} className="w-full" />
          </div>
        </div>

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label className="block text-slate-400 mb-1">Base Seed</label>
            <input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value) || 1)} className="w-full px-2 py-1.5 bg-[#070B14] border border-slate-700 rounded font-mono text-white" />
          </div>
          <select
            value={pattern}
            onChange={(e) => setPattern(e.target.value as 'random' | 'clustered')}
            aria-label="Missing data pattern"
            className="px-2 py-1.5 bg-[#070B14] border border-slate-700 rounded text-slate-200"
          >
            <option value="random">Random</option>
            <option value="clustered">Clustered</option>
          </select>
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value as ScenarioPresetType)}
            aria-label="Scenario preset"
            className="hidden"
          >
            <option value="multiple_simultaneous">Multi</option>
          </select>
          {!running ? (
            <button
              type="button"
              onClick={handleStart}
              className="flex items-center gap-1.5 px-4 py-1.5 bg-cyan-600 hover:bg-cyan-500 rounded font-medium text-white cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" /> Run
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCancel}
              className="flex items-center gap-1.5 px-4 py-1.5 bg-rose-600 hover:bg-rose-500 rounded font-medium text-white cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5" /> Cancel
            </button>
          )}
        </div>
      </div>

      {/* Progress Bar */}
      {running && (
        <div className="p-3 bg-[#0C1220] border border-slate-800 rounded-md space-y-1.5">
          <div className="flex justify-between text-xs font-mono text-slate-300">
            <span>Executing paired Monte Carlo runs in Web Worker...</span>
            <span>{progress.completed} / {progress.total} ({pct}%)</span>
          </div>
          <div className="w-full h-2 bg-[#070B14] rounded overflow-hidden">
            <div className="h-full bg-cyan-500 transition-all duration-150" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      {errorMsg && <div className="p-3 bg-rose-500/10 border border-rose-500/40 rounded text-xs text-rose-300">{errorMsg}</div>}

      {/* Results Visualisation */}
      {monteCarlo && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg h-72">
              <div className="text-xs font-medium text-slate-300 mb-2">
                Penalised Mean vs 95th Percentile Access Time (min-eq) · {monteCarlo.completedRuns} runs ({monteCarlo.totalElapsedMs} ms)
              </div>
              <ResponsiveContainer width="100%" height="88%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="name" stroke="#94A3B8" fontSize={10} />
                  <YAxis stroke="#94A3B8" fontSize={10} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#1E293B', fontSize: 11 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="penalisedMean" name="Mean Penalised (min)" fill="#06B6D4" />
                  <Bar dataKey="p95" name="P95 (min)" fill="#8B5CF6" />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg h-72">
              <div className="text-xs font-medium text-slate-300 mb-2">
                Mean Secondary Transfer Rate (%) vs Unresolved Rate (%)
              </div>
              <ResponsiveContainer width="100%" height="88%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="name" stroke="#94A3B8" fontSize={10} />
                  <YAxis stroke="#94A3B8" fontSize={10} unit="%" />
                  <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#1E293B', fontSize: 11 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="transferRate" name="2° Transfer %" fill="#F59E0B" />
                  <Bar dataKey="unresolvedRate" name="Unresolved %" fill="#EF4444" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-x-auto bg-[#0C1220] border border-slate-800 rounded-lg">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="text-left p-3 font-medium">Algorithm</th>
                  <th className="text-right p-2 font-medium">Mean ± SD</th>
                  <th className="text-right p-2 font-medium">95% CI</th>
                  <th className="text-right p-2 font-medium">Median (IQR)</th>
                  <th className="text-right p-2 font-medium">P90 / P95</th>
                  <th className="text-right p-2 font-medium">2° Trans.</th>
                  <th className="text-right p-2 font-medium">Unresolved</th>
                  <th className="text-right p-2 font-medium">Cap. Viol. Freq</th>
                  <th className="text-right p-3 font-medium">QUBO-SA W/L/T</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {monteCarlo.stats.map((s) => (
                  <tr key={s.algorithmId}>
                    <td className="p-3 font-sans text-slate-200 font-medium">{s.algorithmName}</td>
                    <td className="p-2 text-right text-white">{s.penalisedAccessTime.mean} ± {s.penalisedAccessTime.stdDev}</td>
                    <td className="p-2 text-right text-slate-300">[{s.penalisedAccessTime.ci95Low}, {s.penalisedAccessTime.ci95High}]</td>
                    <td className="p-2 text-right text-slate-300">{s.penalisedAccessTime.median} ({s.penalisedAccessTime.iqr})</td>
                    <td className="p-2 text-right text-slate-400">{s.penalisedAccessTime.p90} / {s.penalisedAccessTime.p95}</td>
                    <td className="p-2 text-right text-amber-300">{s.secondaryTransferRate.mean}%</td>
                    <td className="p-2 text-right text-slate-300">{s.unresolvedRate.mean}%</td>
                    <td className={`p-2 text-right ${s.capacityViolationFreq > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {s.capacityViolationFreq}%
                    </td>
                    <td className="p-3 text-right text-slate-300">
                      {s.algorithmId === 'qubo_sa'
                        ? 'Ref'
                        : `${s.quboWinsVsThis ?? 0} / ${s.thisWinsVsQubo ?? 0} / ${s.tiesVsQubo ?? 0}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-3 py-2 text-[11px] text-slate-400 border-t border-slate-800">
              W/L/T shows paired wins / losses / ties of QUBO-SA vs each competing method on identical scenario seeds (threshold ±0.2 min-eq). Losses are reported transparently.
            </div>
          </div>
        </>
      )}

      {/* Executable Unit Tests Output */}
      {selfTests && (
        <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">
              Mathematical Verification Suite ({selfTests.filter((t) => t.passed).length} / {selfTests.length} passed)
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
            {selfTests.map((t) => (
              <div key={t.id} className="p-2.5 bg-[#070B14] border border-slate-800 rounded flex items-start gap-2">
                {t.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium text-slate-200">{t.name}</span>
                    <span className="text-[10px] font-mono text-slate-500">{t.durationMs}ms</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{t.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
