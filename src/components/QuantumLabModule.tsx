import React, { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Play, Upload } from 'lucide-react';
import { buildQUBO, decodeQUBOState, formatBigPow, quboToIsing } from '../engines/QUBOBuilder';
import {
  generateColabNotebook,
  generateDWaveScript,
  generateQiskitScript,
  runSmallQAOASimulation,
} from '../engines/QuantumExperimentExporter';
import { triggerFileDownload } from '../engines/ResearchReportEngine';
import { generateScenario } from '../engines/ScenarioGenerator';
import { DEFAULT_SA_PARAMS, solveQUBOAnnealing } from '../engines/SimulatedAnnealingSolver';
import { DEFAULT_UNCERTAINTY_PARAMS } from '../engines/UncertaintyModel';
import { HospitalProfile, QAOASimulationResult, RoadNetwork } from '../engines/types';

interface QuantumLabModuleProps {
  network: RoadNetwork;
  hospitals: HospitalProfile[];
}

type LabTab = 'qubo' | 'annealing' | 'quantum_qaoa' | 'complexity';

export const QuantumLabModule: React.FC<QuantumLabModuleProps> = ({ network, hospitals }) => {
  const [tab, setTab] = useState<LabTab>('qubo');
  const [victims, setVictims] = useState(5);
  const [hospCount, setHospCount] = useState(4);
  const [penaltyAssign, setPenaltyAssign] = useState(420);
  const [penaltyCapacity, setPenaltyCapacity] = useState(320);
  const [penaltyUnresolved, setPenaltyUnresolved] = useState(180);
  const [initialTemp, setInitialTemp] = useState(DEFAULT_SA_PARAMS.initialTemp);
  const [finalTemp, setFinalTemp] = useState(DEFAULT_SA_PARAMS.finalTemp);
  const [coolingRate, setCoolingRate] = useState(DEFAULT_SA_PARAMS.coolingRate);
  const [iterations, setIterations] = useState(1800);
  const [restarts, setRestarts] = useState(4);
  const [seed, setSeed] = useState(42);
  const [qaoaDepth, setQaoaDepth] = useState(2);
  const [qaoaResult, setQaoaResult] = useState<QAOASimulationResult | null>(null);
  const [qaoaError, setQaoaError] = useState<string | null>(null);
  const [importedHardware, setImportedHardware] = useState<{ label: string; source: string; energy: number; bitstring: string }[] | null>(null);
  const hwFileRef = useRef<HTMLInputElement | null>(null);

  // Combinatorial complexity sliders
  const [cxVictims, setCxVictims] = useState(20);
  const [cxHospitals, setCxHospitals] = useState(10);
  const [cxAmbulances, setCxAmbulances] = useState(10);

  const labData = useMemo(() => {
    const scenario = generateScenario({
      preset: 'multiple_simultaneous',
      seed,
      victimCount: victims,
      hospitalCount: hospCount,
      ambulanceCount: Math.max(2, Math.ceil(victims / 2)),
      baseHospitals: hospitals,
      baseNetwork: network,
    });
    const qubo = buildQUBO(scenario, DEFAULT_UNCERTAINTY_PARAMS, {
      penaltyAssign,
      penaltyCapacity,
      penaltyUnresolved,
    });
    const ising = quboToIsing(qubo);
    const sa = solveQUBOAnnealing(qubo, scenario, {
      initialTemp,
      finalTemp,
      coolingRate,
      iterationsPerRestart: iterations,
      restarts,
      seed,
      penaltyAssign,
      penaltyCapacity,
      penaltyUnresolved,
    });
    const decoded = decodeQUBOState(qubo, scenario, sa.bestFeasibleState ?? sa.bestState);
    return { scenario, qubo, ising, sa, decoded };
  }, [
    network,
    hospitals,
    victims,
    hospCount,
    penaltyAssign,
    penaltyCapacity,
    penaltyUnresolved,
    initialTemp,
    finalTemp,
    coolingRate,
    iterations,
    restarts,
    seed,
  ]);

  // Compact QUBO subproblem strictly <= 9 qubits for real browser QAOA statevector simulation
  const smallQaoaQubo = useMemo(() => {
    const tinyScn = generateScenario({
      preset: 'single_rural_accident',
      seed: 17,
      victimCount: 2,
      hospitalCount: 3,
      ambulanceCount: 2,
      baseHospitals: hospitals,
      baseNetwork: network,
    });
    // Cap eligible choices to 2 per patient + 1 unresolved = 6 qubits (safe for 2^6 = 64 statevector)
    return buildQUBO(tinyScn, DEFAULT_UNCERTAINTY_PARAMS, {
      penaltyAssign: 260,
      penaltyCapacity: 220,
      penaltyUnresolved: 180,
      maxEligiblePerPatient: 2,
    });
  }, [network, hospitals]);

  const handleRunQAOA = () => {
    setQaoaError(null);
    try {
      const res = runSmallQAOASimulation(smallQaoaQubo, qaoaDepth);
      setQaoaResult(res);
    } catch (e) {
      setQaoaError(e instanceof Error ? e.message : 'QAOA simulation error');
    }
  };

  const handleImportHardware = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        setImportedHardware(parsed.slice(0, 10));
      }
    } catch {
      setQaoaError('Invalid hardware JSON format. Expected array of {label, source, energy, bitstring}.');
    } finally {
      e.target.value = '';
    }
  };

  const matrixSize = Math.min(20, labData.qubo.denseMatrix.length);
  const maxAbsQ = useMemo(() => {
    let m = 1;
    for (let i = 0; i < matrixSize; i++) {
      for (let j = 0; j < matrixSize; j++) {
        m = Math.max(m, Math.abs(labData.qubo.denseMatrix[i][j] ?? 0));
      }
    }
    return m;
  }, [labData.qubo.denseMatrix, matrixSize]);

  const complexityCurve = useMemo(() => {
    return Array.from({ length: 12 }, (_, idx) => {
      const n = idx + 1;
      const log10Raw = n * Math.log10(Math.max(2, cxHospitals));
      return {
        patients: n,
        log10Raw: Number(log10Raw.toFixed(2)),
        log10Reduced: Number((n * Math.log10(Math.max(1.5, cxHospitals * 0.55))).toFixed(2)),
      };
    });
  }, [cxHospitals]);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-4">
        <div className="text-xs font-mono text-violet-400 mb-1">QUANTUM RESEARCH LABORATORY</div>
        <h2 className="text-2xl font-semibold text-white">Quantum-Inspired Computing &amp; QUBO Lab</h2>
        <p className="text-sm text-slate-400 mt-1">
          Inspect the mathematical QUBO matrix with binary slack encoding, run classical simulated annealing,
          simulate small QAOA circuits (≤10 qubits), and export Qiskit / D-Wave / Colab scripts.
        </p>
      </div>

      {/* Execution Category Clarity Banner */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="p-3 bg-[#0C1220] border border-violet-500/40 rounded-md">
          <div className="font-semibold text-violet-300">1. Classical Quantum-Inspired</div>
          <div className="text-slate-400 mt-0.5">Simulated annealing applied to QUBO on your CPU. Active below.</div>
        </div>
        <div className="p-3 bg-[#0C1220] border border-cyan-500/40 rounded-md">
          <div className="font-semibold text-cyan-300">2. Quantum Circuit Simulation</div>
          <div className="text-slate-400 mt-0.5">Exact browser statevector QAOA capped at ≤10 qubits.</div>
        </div>
        <div className="p-3 bg-[#0C1220] border border-slate-700 rounded-md">
          <div className="font-semibold text-slate-300">3. Actual Quantum Hardware</div>
          <div className="text-slate-400 mt-0.5">
            {importedHardware ? 'External JSON results imported.' : 'Not connected — no hardware jobs fabricated.'}
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        {[
          { id: 'qubo', label: 'QUBO Matrix Inspector' },
          { id: 'annealing', label: 'Simulated Annealing Solver' },
          { id: 'quantum_qaoa', label: 'QAOA Simulator & Exports' },
          { id: 'complexity', label: 'Combinatorial Complexity' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as LabTab)}
            className={`px-3.5 py-2 rounded-md text-xs font-medium border cursor-pointer whitespace-nowrap ${
              tab === t.id
                ? 'bg-violet-500/20 border-violet-500/50 text-violet-200'
                : 'bg-[#0C1220] border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: QUBO MATRIX INSPECTOR */}
      {tab === 'qubo' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-4 p-4 bg-[#0C1220] border border-slate-800 rounded-lg">
            <h3 className="text-sm font-semibold text-white">QUBO Construction Controls</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Victims ({victims})</label>
                <input type="range" min={2} max={12} value={victims} onChange={(e) => setVictims(Number(e.target.value))} className="w-full" />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Hospitals ({hospCount})</label>
                <input type="range" min={2} max={8} value={hospCount} onChange={(e) => setHospCount(Number(e.target.value))} className="w-full" />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Assignment Penalty P_assign</span>
                <span className="font-mono text-white tabular-nums">{penaltyAssign}</span>
              </div>
              <input type="range" min={100} max={900} step={20} value={penaltyAssign} onChange={(e) => setPenaltyAssign(Number(e.target.value))} className="w-full" />
            </div>
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Capacity Penalty P_cap</span>
                <span className="font-mono text-white tabular-nums">{penaltyCapacity}</span>
              </div>
              <input type="range" min={80} max={800} step={20} value={penaltyCapacity} onChange={(e) => setPenaltyCapacity(Number(e.target.value))} className="w-full" />
            </div>
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Unresolved Cost P_unres</span>
                <span className="font-mono text-white tabular-nums">{penaltyUnresolved}</span>
              </div>
              <input type="range" min={80} max={400} step={10} value={penaltyUnresolved} onChange={(e) => setPenaltyUnresolved(Number(e.target.value))} className="w-full" />
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-1.5 text-xs font-mono tabular-nums">
              <div className="flex justify-between"><span className="text-slate-400">Total binary vars:</span><span className="text-white">{labData.qubo.variables.length}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Assign x(i,j):</span><span className="text-cyan-300">{labData.qubo.numAssignVars}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Unresolved x(i,U):</span><span className="text-amber-300">{labData.qubo.numUnresolvedVars}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Slack s(j,k):</span><span className="text-violet-300">{labData.qubo.numSlackVars}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Pruned ineligible:</span><span className="text-emerald-400">{labData.qubo.numPrunedIneligible}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Quadratic couplings:</span><span className="text-white">{labData.qubo.numQuadraticTerms}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Constant offset:</span><span className="text-slate-300">{labData.qubo.offset}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Best energy E(z):</span><span className="text-violet-300">{labData.sa.bestFeasibleEnergy ?? labData.sa.bestEnergy}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Constraint status:</span><span className={labData.decoded.isFeasible ? 'text-emerald-400' : 'text-rose-400'}>{labData.decoded.isFeasible ? 'Feasible' : `${labData.decoded.violations} violations`}</span></div>
            </div>
          </div>

          <div className="lg:col-span-8 p-4 bg-[#0C1220] border border-slate-800 rounded-lg space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                Upper-Triangular QUBO Matrix Heatmap (showing first {matrixSize}×{matrixSize} variables)
              </h3>
              <span className="text-[11px] text-slate-400 font-mono">
                E(z) = zᵀQz + {labData.qubo.offset}
              </span>
            </div>
            <div className="p-3 bg-[#070B14] border border-slate-800 rounded-md font-mono text-[11px] text-slate-300 overflow-x-auto">
              min Σ c(i,j)x(i,j) + P_unres Σ x(i,U) + P_assign Σ (Σx(i,·) − 1)² + P_cap Σ (Σx(·,j) + Σw·s(j,k) − C_j)²
            </div>

            <div className="overflow-x-auto">
              <div
                className="inline-grid gap-[2px] bg-[#070B14] p-2 rounded border border-slate-800"
                style={{ gridTemplateColumns: `repeat(${matrixSize}, minmax(18px, 24px))` }}
              >
                {Array.from({ length: matrixSize }).map((_, r) =>
                  Array.from({ length: matrixSize }).map((__, c) => {
                    const val = r <= c ? labData.qubo.denseMatrix[r]?.[c] ?? 0 : 0;
                    const intensity = Math.min(1, Math.abs(val) / maxAbsQ);
                    const bg =
                      val === 0
                        ? 'rgba(15, 23, 42, 0.8)'
                        : val > 0
                        ? `rgba(139, 92, 246, ${0.18 + intensity * 0.82})`
                        : `rgba(6, 182, 212, ${0.18 + intensity * 0.82})`;
                    return (
                      <div
                        key={`${r}-${c}`}
                        title={`${labData.qubo.variables[r]?.name} × ${labData.qubo.variables[c]?.name} = ${val}`}
                        style={{ backgroundColor: bg }}
                        className="h-5 rounded-[2px] border border-slate-900/40"
                      />
                    );
                  })
                )}
              </div>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-sm bg-cyan-500/80" /> Negative linear/bias</span>
              <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-sm bg-violet-500/80" /> Positive quadratic penalty</span>
              <span>Hover any cell for exact coefficient.</span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SIMULATED ANNEALING SOLVER */}
      {tab === 'annealing' && (
        <div className="space-y-6">
          <div className="p-3 bg-[#0C1220] border border-violet-500/35 rounded-md text-xs text-violet-200">
            <strong>Accurate Solver Label:</strong> {labData.sa.solverLabel}. Executes deterministically on your CPU using Metropolis acceptance — no quantum computer is invoked.
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 p-4 bg-[#0C1220] border border-slate-800 rounded-lg space-y-3">
              <h3 className="text-sm font-semibold text-white">Annealing Schedule Parameters</h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">Initial Temp T₀</label>
                  <input type="number" value={initialTemp} onChange={(e) => setInitialTemp(Math.max(10, Number(e.target.value)))} className="w-full px-2 py-1.5 bg-[#070B14] border border-slate-700 rounded font-mono text-white" />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Final Temp T_f</label>
                  <input type="number" step={0.1} value={finalTemp} onChange={(e) => setFinalTemp(Math.max(0.05, Number(e.target.value)))} className="w-full px-2 py-1.5 bg-[#070B14] border border-slate-700 rounded font-mono text-white" />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Cooling Rate α</label>
                  <input type="number" step={0.001} min={0.9} max={0.9999} value={coolingRate} onChange={(e) => setCoolingRate(Math.min(0.9999, Math.max(0.9, Number(e.target.value))))} className="w-full px-2 py-1.5 bg-[#070B14] border border-slate-700 rounded font-mono text-white" />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Iterations / Restart</label>
                  <input type="number" step={200} min={200} max={8000} value={iterations} onChange={(e) => setIterations(Math.max(200, Number(e.target.value)))} className="w-full px-2 py-1.5 bg-[#070B14] border border-slate-700 rounded font-mono text-white" />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Restarts</label>
                  <input type="number" min={1} max={10} value={restarts} onChange={(e) => setRestarts(Math.max(1, Number(e.target.value)))} className="w-full px-2 py-1.5 bg-[#070B14] border border-slate-700 rounded font-mono text-white" />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Random Seed</label>
                  <input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value) || 1)} className="w-full px-2 py-1.5 bg-[#070B14] border border-slate-700 rounded font-mono text-white" />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 space-y-1 text-xs font-mono tabular-nums">
                <div className="flex justify-between"><span className="text-slate-400">Accepted moves:</span><span className="text-emerald-400">{labData.sa.acceptedTotal}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Rejected moves:</span><span className="text-slate-300">{labData.sa.rejectedTotal}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Best overall E:</span><span className="text-violet-300">{labData.sa.bestEnergy}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Best feasible E:</span><span className="text-cyan-300">{labData.sa.bestFeasibleEnergy ?? 'None'}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">CPU runtime:</span><span className="text-white">{labData.sa.runtimeMs} ms</span></div>
              </div>
            </div>

            <div className="lg:col-span-8 space-y-4">
              <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg h-64">
                <div className="text-xs font-medium text-slate-300 mb-2">Energy Convergence (Current vs Best-So-Far)</div>
                <ResponsiveContainer width="100%" height="90%">
                  <LineChart data={labData.sa.convergence}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis dataKey="iteration" stroke="#94A3B8" fontSize={10} />
                    <YAxis stroke="#94A3B8" fontSize={10} />
                    <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#1E293B', fontSize: 11 }} />
                    <Line type="monotone" dataKey="currentEnergy" name="Current E" stroke="#64748B" dot={false} strokeWidth={1.2} />
                    <Line type="monotone" dataKey="bestEnergy" name="Best E" stroke="#8B5CF6" dot={false} strokeWidth={2.2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg h-52">
                  <div className="text-xs font-medium text-slate-300 mb-2">Temperature Schedule</div>
                  <ResponsiveContainer width="100%" height="88%">
                    <LineChart data={labData.sa.convergence}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                      <XAxis dataKey="iteration" stroke="#94A3B8" fontSize={10} />
                      <YAxis stroke="#94A3B8" fontSize={10} />
                      <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#1E293B', fontSize: 11 }} />
                      <Line type="monotone" dataKey="temperature" name="Temp" stroke="#F59E0B" dot={false} strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg h-52">
                  <div className="text-xs font-medium text-slate-300 mb-2">Constraint Violations vs Iteration</div>
                  <ResponsiveContainer width="100%" height="88%">
                    <LineChart data={labData.sa.convergence}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                      <XAxis dataKey="iteration" stroke="#94A3B8" fontSize={10} />
                      <YAxis stroke="#94A3B8" fontSize={10} />
                      <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#1E293B', fontSize: 11 }} />
                      <Line type="monotone" dataKey="violations" name="Violations" stroke="#EF4444" dot={false} strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: GENUINE QUANTUM COMPUTING LAB & EXPORTS */}
      {tab === 'quantum_qaoa' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 p-4 bg-[#0C1220] border border-slate-800 rounded-lg space-y-4">
              <h3 className="text-sm font-semibold text-white">Small-Instance Statevector QAOA Simulator</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Exact complex statevector simulation on a reduced 2-victim, 3-hospital QUBO subproblem
                ({smallQaoaQubo.variables.length} qubits, {1 << smallQaoaQubo.variables.length} basis states).
                Strictly labeled as <strong>quantum circuit simulation</strong> on classical hardware.
              </p>

              <div className="flex items-center gap-3">
                <label className="text-xs text-slate-300">Circuit Depth p:</label>
                {[1, 2, 3].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setQaoaDepth(p)}
                    className={`px-3 py-1 rounded border text-xs font-mono cursor-pointer ${
                      qaoaDepth === p ? 'border-cyan-500 bg-cyan-500/20 text-cyan-200' : 'border-slate-700 text-slate-400'
                    }`}
                  >
                    p={p}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleRunQAOA}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 rounded-md text-xs font-medium text-white cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" /> Run Exact Statevector QAOA
              </button>

              {qaoaError && <div className="text-xs text-rose-400">{qaoaError}</div>}

              <div className="pt-3 border-t border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-white">Export Runnable Quantum Experiments</div>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => triggerFileDownload('traumaroute_q_qiskit_qaoa.py', generateQiskitScript(smallQaoaQubo, qaoaDepth), 'text/x-python')}
                    className="flex items-center justify-between px-3 py-2 bg-[#070B14] hover:bg-slate-800 border border-slate-700 rounded text-xs text-slate-200 cursor-pointer"
                  >
                    <span>Qiskit QAOA Python Script</span>
                    <Download className="w-3.5 h-3.5 text-cyan-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerFileDownload('traumaroute_q_dwave_ocean.py', generateDWaveScript(smallQaoaQubo), 'text/x-python')}
                    className="flex items-center justify-between px-3 py-2 bg-[#070B14] hover:bg-slate-800 border border-slate-700 rounded text-xs text-slate-200 cursor-pointer"
                  >
                    <span>D-Wave Ocean SDK Script</span>
                    <Download className="w-3.5 h-3.5 text-violet-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerFileDownload('traumaroute_q_colab.ipynb', generateColabNotebook(smallQaoaQubo, qaoaDepth), 'application/json')}
                    className="flex items-center justify-between px-3 py-2 bg-[#070B14] hover:bg-slate-800 border border-slate-700 rounded text-xs text-slate-200 cursor-pointer"
                  >
                    <span>Google Colab Notebook (.ipynb)</span>
                    <Download className="w-3.5 h-3.5 text-amber-400" />
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-white">Import External Quantum Hardware Results</div>
                <input ref={hwFileRef} type="file" accept=".json" onChange={handleImportHardware} className="hidden" />
                <button
                  type="button"
                  onClick={() => hwFileRef.current?.click()}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-transparent hover:bg-slate-800 border border-slate-700 rounded text-xs text-slate-300 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Import Verified Hardware JSON
                </button>
                <p className="text-[11px] text-slate-500">
                  Hardware execution metrics remain blank until real external job output is imported.
                </p>
              </div>
            </div>

            <div className="lg:col-span-7 p-4 bg-[#0C1220] border border-slate-800 rounded-lg space-y-4">
              <h3 className="text-sm font-semibold text-white">QAOA Measurement Distribution vs Exact Classical Optimum</h3>
              {qaoaResult ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                    <div className="p-2.5 bg-[#070B14] border border-slate-800 rounded">
                      <div className="text-slate-400 font-sans text-[11px]">Expected E</div>
                      <div className="text-cyan-300 font-semibold">{qaoaResult.expectedEnergy}</div>
                    </div>
                    <div className="p-2.5 bg-[#070B14] border border-slate-800 rounded">
                      <div className="text-slate-400 font-sans text-[11px]">Exact Min E</div>
                      <div className="text-emerald-400 font-semibold">{qaoaResult.exactMinEnergy}</div>
                    </div>
                    <div className="p-2.5 bg-[#070B14] border border-slate-800 rounded">
                      <div className="text-slate-400 font-sans text-[11px]">Approx. Ratio</div>
                      <div className="text-violet-300 font-semibold">{(qaoaResult.approximationRatio * 100).toFixed(1)}%</div>
                    </div>
                    <div className="p-2.5 bg-[#070B14] border border-slate-800 rounded">
                      <div className="text-slate-400 font-sans text-[11px]">Sim Runtime</div>
                      <div className="text-white font-semibold">{qaoaResult.runtimeMs} ms</div>
                    </div>
                  </div>

                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={qaoaResult.topStates}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                        <XAxis dataKey="bitstring" stroke="#94A3B8" fontSize={10} />
                        <YAxis stroke="#94A3B8" fontSize={10} unit="%" />
                        <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#1E293B', fontSize: 11 }} />
                        <Bar dataKey="probability" name="Measurement Prob %" fill="#06B6D4" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="text-[11px] font-mono text-slate-400">
                    Optimal bitstring: <span className="text-emerald-400">{qaoaResult.exactMinBitstring}</span> · γ=[{qaoaResult.gamma.join(', ')}] · β=[{qaoaResult.beta.join(', ')}]
                  </div>
                </>
              ) : (
                <div className="h-64 flex flex-col items-center justify-center text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-md p-6">
                  <p>Click <strong>Run Exact Statevector QAOA</strong> to compute exact amplitudes across {1 << smallQaoaQubo.variables.length} computational basis states and compare against the exact classical optimum.</p>
                </div>
              )}

              {importedHardware && (
                <div className="pt-3 border-t border-slate-800 text-xs">
                  <div className="font-semibold text-white mb-2">Imported External Hardware Results</div>
                  <div className="space-y-1 font-mono">
                    {importedHardware.map((hw, i) => (
                      <div key={i} className="flex justify-between p-2 bg-[#070B14] rounded border border-slate-800">
                        <span>{hw.label} ({hw.source})</span>
                        <span className="text-emerald-400">E={hw.energy} · {hw.bitstring}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: COMBINATORIAL COMPLEXITY VISUALISER */}
      {tab === 'complexity' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 p-5 bg-[#0C1220] border border-slate-800 rounded-lg space-y-5">
            <h3 className="text-sm font-semibold text-white">Search Space Growth Explorer</h3>
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Accident Victims (N)</span>
                <span className="font-mono text-white tabular-nums">{cxVictims}</span>
              </div>
              <input type="range" min={1} max={35} value={cxVictims} onChange={(e) => setCxVictims(Number(e.target.value))} className="w-full" />
            </div>
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Hospitals (H)</span>
                <span className="font-mono text-white tabular-nums">{cxHospitals}</span>
              </div>
              <input type="range" min={2} max={25} value={cxHospitals} onChange={(e) => setCxHospitals(Number(e.target.value))} className="w-full" />
            </div>
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Simulated Ambulances (A)</span>
                <span className="font-mono text-white tabular-nums">{cxAmbulances}</span>
              </div>
              <input type="range" min={1} max={30} value={cxAmbulances} onChange={(e) => setCxAmbulances(Number(e.target.value))} className="w-full" />
            </div>

            <div className="p-3.5 bg-[#070B14] border border-slate-800 rounded-md space-y-2">
              <div className="text-xs text-slate-400">Raw patient-to-hospital assignments (H^N)</div>
              <div className="text-lg font-mono font-semibold text-violet-300 break-all tabular-nums">
                {formatBigPow(cxHospitals, cxVictims)}
              </div>
              <div className="text-[11px] text-slate-400 pt-1">
                Benchmark examples: 10 victims / 5 hospitals = <span className="font-mono text-slate-200">9,765,625</span> ·
                20 victims / 10 hospitals = <span className="font-mono text-slate-200">100,000,000,000,000,000,000</span>.
              </div>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              This represents the unconstrained search space — <strong>not</strong> the runtime complexity of an
              efficient classical solver. Eligibility filtering and capacity constraints prune infeasible states,
              and polynomial-time Min-Cost Flow solves linearised subproblems directly. Quantum computing is not
              automatically faster.
            </p>
          </div>

          <div className="lg:col-span-7 p-5 bg-[#0C1220] border border-slate-800 rounded-lg h-96">
            <h3 className="text-sm font-semibold text-white mb-3">
              Log₁₀ Search Space: Raw H^N vs Capability-Filtered Space (H={cxHospitals})
            </h3>
            <ResponsiveContainer width="100%" height="90%">
              <LineChart data={complexityCurve}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="patients" stroke="#94A3B8" fontSize={11} label={{ value: 'Victims (N)', position: 'insideBottom', offset: -4, fill: '#94A3B8', fontSize: 11 }} />
                <YAxis stroke="#94A3B8" fontSize={11} label={{ value: 'log₁₀(states)', angle: -90, position: 'insideLeft', fill: '#94A3B8', fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#1E293B', fontSize: 11 }} />
                <Line type="monotone" dataKey="log10Raw" name="Raw H^N (log₁₀)" stroke="#8B5CF6" strokeWidth={2.5} />
                <Line type="monotone" dataKey="log10Reduced" name="Pruned Est. (log₁₀)" stroke="#06B6D4" strokeWidth={2} strokeDasharray="5 5" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
};
