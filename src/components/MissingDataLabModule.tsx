import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { runAllBenchmarksOnScenario } from '../engines/MonteCarloEngine';
import { generateScenario } from '../engines/ScenarioGenerator';
import { DEFAULT_UNCERTAINTY_PARAMS } from '../engines/UncertaintyModel';
import { HospitalProfile, RoadNetwork } from '../engines/types';

interface MissingDataLabModuleProps {
  network: RoadNetwork;
  hospitals: HospitalProfile[];
}

export const MissingDataLabModule: React.FC<MissingDataLabModuleProps> = ({
  network,
  hospitals,
}) => {
  const [missingCapPct, setMissingCapPct] = useState(40);
  const [missingReadyPct, setMissingReadyPct] = useState(30);
  const [outdatedPct, setOutdatedPct] = useState(25);
  const [unknownAmbPct, setUnknownAmbPct] = useState(20);
  const [unknownCapSlotPct, setUnknownCapSlotPct] = useState(20);
  const [roadFailPct, setRoadFailPct] = useState(15);
  const [commsDisruptionPct, setCommsDisruptionPct] = useState(20);
  const [pattern, setPattern] = useState<'random' | 'clustered'>('clustered');
  const [seed, setSeed] = useState(707);

  // Compute real sweep from 0% to 100% missing capability/readiness
  const sweepData = useMemo(() => {
    const levels = [0, 20, 40, 60, 80, 100];
    return levels.map((lvl) => {
      const scn = generateScenario({
        preset: 'multiple_simultaneous',
        seed: seed + lvl,
        victimCount: 16,
        hospitalCount: 10,
        ambulanceCount: 8,
        baseHospitals: hospitals,
        baseNetwork: network,
        missingData: {
          missingCapabilityPct: lvl,
          missingReadinessPct: Math.round(lvl * 0.85),
          outdatedRecordPct: outdatedPct,
          unknownAmbulancePct: unknownAmbPct,
          unknownCapacityPct: unknownCapSlotPct,
          roadFailurePct: roadFailPct,
          commsDisruptionPct: Math.round(lvl * 0.4),
          pattern,
        },
      });
      const res = runAllBenchmarksOnScenario(
        scn,
        ['nearest_hospital', 'nearest_eligible', 'greedy_uncertainty', 'classical_min_cost_flow', 'qubo_sa'],
        DEFAULT_UNCERTAINTY_PARAMS,
        { iterationsPerRestart: 900, restarts: 2, seed: seed + lvl }
      );
      const get = (id: string) => res.find((r) => r.algorithmId === id);
      return {
        missingPct: lvl,
        nearestPen: get('nearest_hospital')?.meanPenalisedAccessMin ?? 0,
        flowPen: get('classical_min_cost_flow')?.meanPenalisedAccessMin ?? 0,
        quboPen: get('qubo_sa')?.meanPenalisedAccessMin ?? 0,
        nearestTransfer: get('nearest_hospital')?.secondaryTransferRate ?? 0,
        flowUnres: get('classical_min_cost_flow')?.unresolvedRate ?? 0,
        quboUnres: get('qubo_sa')?.unresolvedRate ?? 0,
        nearestUnsafe: get('nearest_hospital')?.unsuitableTruthRate ?? 0,
        flowUnsafe: get('classical_min_cost_flow')?.unsuitableTruthRate ?? 0,
        quboUnsafe: get('qubo_sa')?.unsuitableTruthRate ?? 0,
      };
    });
  }, [network, hospitals, seed, outdatedPct, unknownAmbPct, unknownCapSlotPct, roadFailPct, pattern]);

  // Single interactive stress point from exact slider values
  const liveStress = useMemo(() => {
    const scn = generateScenario({
      preset: 'multiple_simultaneous',
      seed,
      victimCount: 20,
      hospitalCount: 10,
      ambulanceCount: 10,
      baseHospitals: hospitals,
      baseNetwork: network,
      missingData: {
        missingCapabilityPct: missingCapPct,
        missingReadinessPct: missingReadyPct,
        outdatedRecordPct: outdatedPct,
        unknownAmbulancePct: unknownAmbPct,
        unknownCapacityPct: unknownCapSlotPct,
        roadFailurePct: roadFailPct,
        commsDisruptionPct,
        pattern,
      },
    });
    const res = runAllBenchmarksOnScenario(
      scn,
      ['nearest_hospital', 'nearest_eligible', 'greedy_uncertainty', 'classical_min_cost_flow', 'qubo_sa'],
      DEFAULT_UNCERTAINTY_PARAMS,
      { iterationsPerRestart: 1200, restarts: 2, seed }
    );
    return { scn, res };
  }, [network, hospitals, seed, missingCapPct, missingReadyPct, outdatedPct, unknownAmbPct, unknownCapSlotPct, roadFailPct, commsDisruptionPct, pattern]);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-4">
        <div className="text-xs font-mono text-amber-400 mb-1">INFRASTRUCTURE FAILURE LABORATORY</div>
        <h2 className="text-2xl font-semibold text-white">Missing Data Stress-Testing Laboratory</h2>
        <p className="text-sm text-slate-400 mt-1">
          Hidden ground truth is strictly isolated from every algorithm. Algorithms receive only degraded
          observations and may explicitly abstain (unresolved) rather than guess.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 p-4 bg-[#0C1220] border border-slate-800 rounded-lg space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Failure Controls</h3>
            <div className="flex items-center gap-1">
              {(['random', 'clustered'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPattern(p)}
                  className={`px-2 py-1 rounded border capitalize cursor-pointer ${
                    pattern === p ? 'border-amber-500 bg-amber-500/15 text-amber-300' : 'border-slate-700 text-slate-400'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {[
            { label: 'Missing Capabilities', val: missingCapPct, set: setMissingCapPct },
            { label: 'Missing Readiness', val: missingReadyPct, set: setMissingReadyPct },
            { label: 'Outdated Records', val: outdatedPct, set: setOutdatedPct },
            { label: 'Unknown Ambulances', val: unknownAmbPct, set: setUnknownAmbPct },
            { label: 'Unknown Capacity', val: unknownCapSlotPct, set: setUnknownCapSlotPct },
            { label: 'Road Network Failures', val: roadFailPct, set: setRoadFailPct },
            { label: 'Comms Disruption', val: commsDisruptionPct, set: setCommsDisruptionPct },
          ].map((ctrl) => (
            <div key={ctrl.label}>
              <div className="flex justify-between text-slate-400 mb-0.5">
                <span>{ctrl.label}</span>
                <span className="font-mono text-white tabular-nums">{ctrl.val}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={ctrl.val}
                onChange={(e) => ctrl.set(Number(e.target.value))}
                className="w-full"
              />
            </div>
          ))}

          <div className="flex items-center justify-between pt-2 border-t border-slate-800">
            <span className="text-slate-400">Experiment Seed</span>
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value) || 1)}
              className="w-24 px-2 py-1 bg-[#070B14] border border-slate-700 rounded font-mono text-white"
            />
          </div>
        </div>

        <div className="lg:col-span-8 space-y-4">
          <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg h-72">
            <div className="text-xs font-medium text-slate-300 mb-2">
              Missing Data % vs Penalised Treatment Accessibility (min-eq, lower is better)
            </div>
            <ResponsiveContainer width="100%" height="90%">
              <LineChart data={sweepData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="missingPct" stroke="#94A3B8" fontSize={11} unit="%" />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#1E293B', fontSize: 11 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="nearestPen" name="Baseline A: Nearest" stroke="#EF4444" strokeWidth={2} />
                <Line type="monotone" dataKey="flowPen" name="Baseline D: Min-Cost Flow" stroke="#06B6D4" strokeWidth={2} />
                <Line type="monotone" dataKey="quboPen" name="Method E: QUBO-SA" stroke="#8B5CF6" strokeWidth={2} strokeDasharray="4 4" />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg h-64">
            <div className="text-xs font-medium text-slate-300 mb-2">
              Ground-Truth Unsuitable Destination Rate (%) vs Missing Data %
            </div>
            <ResponsiveContainer width="100%" height="90%">
              <LineChart data={sweepData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="missingPct" stroke="#94A3B8" fontSize={11} unit="%" />
                <YAxis stroke="#94A3B8" fontSize={11} unit="%" />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#1E293B', fontSize: 11 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="nearestUnsafe" name="Nearest Unsuitable %" stroke="#EF4444" strokeWidth={2} />
                <Line type="monotone" dataKey="flowUnsafe" name="Min-Cost Flow Unsuitable %" stroke="#06B6D4" strokeWidth={2} />
                <Line type="monotone" dataKey="quboUnsafe" name="QUBO-SA Unsuitable %" stroke="#8B5CF6" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Live Snapshot Table */}
      <div className="overflow-x-auto bg-[#0C1220] border border-slate-800 rounded-lg">
        <div className="px-4 py-2.5 border-b border-slate-800 text-xs text-slate-300 font-medium">
          Current Stress Configuration Output (20 victims · {liveStress.scn.disruptedEdgeIds.length} disrupted road segments · Pattern: {pattern})
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800">
              <th className="text-left p-3 font-medium">Algorithm</th>
              <th className="text-right p-2 font-medium">Penalised Access</th>
              <th className="text-right p-2 font-medium">Ground-Truth Unsuitable</th>
              <th className="text-right p-2 font-medium">Abstained / Unresolved</th>
              <th className="text-right p-2 font-medium">Cap. Violations</th>
              <th className="text-center p-3 font-medium">Observed Feasible</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
            {liveStress.res.map((r) => (
              <tr key={r.algorithmId}>
                <td className="p-3 font-sans text-slate-200">{r.algorithmName}</td>
                <td className="p-2 text-right text-white">{r.meanPenalisedAccessMin} min</td>
                <td className="p-2 text-right text-amber-300">{r.unsuitableTruthRate}%</td>
                <td className="p-2 text-right text-slate-300">{r.unresolvedCount} ({r.unresolvedRate}%)</td>
                <td className={`p-2 text-right ${r.feasibility.capacityViolations > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {r.feasibility.capacityViolations}
                </td>
                <td className={`p-3 text-center font-sans ${r.feasibility.isFeasible ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {r.feasibility.isFeasible ? 'Yes' : 'No'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
