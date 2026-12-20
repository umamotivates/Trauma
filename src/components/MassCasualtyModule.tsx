import React, { useMemo, useState } from 'react';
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
import { Play, TriangleAlert } from 'lucide-react';
import { runAllBenchmarksOnScenario } from '../engines/MonteCarloEngine';
import { generateScenario, getScenarioPresets } from '../engines/ScenarioGenerator';
import { DEFAULT_UNCERTAINTY_PARAMS } from '../engines/UncertaintyModel';
import {
  AlgorithmId,
  AllocationBenchmarkResult,
  HospitalProfile,
  RoadNetwork,
  ScenarioData,
  ScenarioPresetType,
} from '../engines/types';
import { MapAmbulanceOverlay, MapRouteOverlay, RaichurMap } from './RaichurMap';

interface MassCasualtyModuleProps {
  network: RoadNetwork;
  hospitals: HospitalProfile[];
  offlineTiles: boolean;
  onScenarioResult: (scenario: ScenarioData, results: AllocationBenchmarkResult[]) => void;
}

export const MassCasualtyModule: React.FC<MassCasualtyModuleProps> = ({
  network,
  hospitals,
  offlineTiles,
  onScenarioResult,
}) => {
  const presets = getScenarioPresets();
  const [preset, setPreset] = useState<ScenarioPresetType>('multiple_simultaneous');
  const [victimCount, setVictimCount] = useState(20);
  const [hospitalCount, setHospitalCount] = useState(10);
  const [ambulanceCount, setAmbulanceCount] = useState(10);
  const [missingPct, setMissingPct] = useState(20);
  const [roadFailurePct, setRoadFailurePct] = useState(10);
  const [seed, setSeed] = useState(2026);
  const [saIters, setSaIters] = useState(2000);
  const [saRestarts, setSaRestarts] = useState(3);
  const [compareAlg, setCompareAlg] = useState<AlgorithmId>('qubo_sa');
  const [animateAmbs, setAnimateAmbs] = useState(true);
  const [runCounter, setRunCounter] = useState(1);

  const computed = useMemo(() => {
    void runCounter;
    const scenario = generateScenario({
      preset,
      seed,
      victimCount,
      hospitalCount,
      ambulanceCount,
      baseHospitals: hospitals,
      baseNetwork: network,
      missingData: {
        missingCapabilityPct: missingPct,
        missingReadinessPct: Math.round(missingPct * 0.8),
        roadFailurePct,
        outdatedRecordPct: Math.round(missingPct * 0.6),
      },
    });

    const algs: AlgorithmId[] = [
      'nearest_hospital',
      'nearest_eligible',
      'greedy_uncertainty',
      'classical_min_cost_flow',
      'qubo_sa',
    ];
    if (victimCount <= 8) algs.push('exact_exhaustive');

    const results = runAllBenchmarksOnScenario(scenario, algs, DEFAULT_UNCERTAINTY_PARAMS, {
      iterationsPerRestart: saIters,
      restarts: saRestarts,
      seed,
    });
    return { scenario, results };
  }, [preset, seed, victimCount, hospitalCount, ambulanceCount, missingPct, roadFailurePct, saIters, saRestarts, hospitals, network, runCounter]);

  const activeResult =
    computed.results.find((r) => r.algorithmId === compareAlg) ?? computed.results[0];

  const handleRerun = () => {
    setRunCounter((c) => c + 1);
    onScenarioResult(computed.scenario, computed.results);
  };

  // Build map overlays for Q-Navigator
  const mapOverlays = useMemo(() => {
    const routes: MapRouteOverlay[] = [];
    const ambs: MapAmbulanceOverlay[] = [];
    const hMap = new Map(computed.scenario.observedHospitals.map((h) => [h.id, h]));
    const pMap = new Map(computed.scenario.patients.map((p) => [p.id, p]));
    const seenPairs = new Set<string>();

    const color =
      compareAlg === 'qubo_sa'
        ? '#8B5CF6'
        : compareAlg === 'classical_min_cost_flow'
        ? '#06B6D4'
        : compareAlg === 'nearest_hospital'
        ? '#EF4444'
        : '#10B981';

    for (const asg of activeResult.assignments) {
      if (!asg.hospitalId || asg.status === 'unresolved') continue;
      const p = pMap.get(asg.patientId);
      const h = hMap.get(asg.hospitalId);
      if (!p || !h) continue;
      const key = `${p.nodeId}->${h.id}`;
      if (!seenPairs.has(key)) {
        seenPairs.add(key);
        const route = computed.scenario.travelMatrix[p.nodeId]?.[h.id];
        if (route?.found && route.coordinates.length >= 2) {
          routes.push({
            id: key,
            label: `${p.nodeId} → ${h.shortName}`,
            coordinates: route.coordinates,
            color,
            weight: 3,
            animate: true,
          });
        }
      }
      ambs.push({
        id: asg.patientId,
        label: asg.ambulanceId ?? `Sim Transport ${asg.patientId}`,
        from: [p.lat, p.lng],
        to: [h.lat, h.lng],
        color,
      });
    }
    return { routes, ambs: ambs.slice(0, 20) };
  }, [activeResult, computed.scenario, compareAlg]);

  // Hospital load before vs after chart
  const loadData = useMemo(() => {
    const nearest = computed.results.find((r) => r.algorithmId === 'nearest_hospital');
    return computed.scenario.observedHospitals.map((h) => ({
      name: h.shortName.slice(0, 12),
      capacity: h.simulatedCapacity,
      nearestLoad: nearest?.hospitalLoadAfter[h.id] ?? 0,
      selectedLoad: activeResult.hospitalLoadAfter[h.id] ?? 0,
    }));
  }, [computed, activeResult]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="text-xs font-mono text-violet-400 mb-1">MODE 2 · Q-NAVIGATOR</div>
          <h2 className="text-2xl font-semibold text-white">Mass-Casualty Resource Optimisation</h2>
          <p className="text-sm text-slate-400 mt-1">
            Classical graph routing computes travel paths. The optimisation engine allocates victims to eligible hospitals &amp; simulated ambulances under capacity constraints.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRerun}
          className="flex items-center gap-2 px-4 py-2 bg-violet-600 hover:bg-violet-500 rounded-md text-xs font-medium text-white cursor-pointer whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5" /> Recompute &amp; Save to Report
        </button>
      </div>

      {/* Scenario Configuration Bar */}
      <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label className="block text-xs text-slate-400 mb-1">Disaster Preset</label>
          <select
            value={preset}
            onChange={(e) => {
              const p = e.target.value as ScenarioPresetType;
              setPreset(p);
              setVictimCount(presets[p].defaultVictims);
              setAmbulanceCount(presets[p].defaultAmbulances);
            }}
            className="w-full px-2.5 py-2 bg-[#070B14] border border-slate-700 rounded-md text-xs text-slate-200"
          >
            {Object.entries(presets).map(([k, m]) => (
              <option key={k} value={k}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Victims ({victimCount})</label>
            <input
              type="range"
              min={1}
              max={60}
              value={victimCount}
              onChange={(e) => setVictimCount(Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Hosp. ({hospitalCount})</label>
            <input
              type="range"
              min={2}
              max={24}
              value={hospitalCount}
              onChange={(e) => setHospitalCount(Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Ambs ({ambulanceCount})</label>
            <input
              type="range"
              min={1}
              max={40}
              value={ambulanceCount}
              onChange={(e) => setAmbulanceCount(Number(e.target.value))}
              className="w-full"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Missing Data ({missingPct}%)</label>
            <input
              type="range"
              min={0}
              max={90}
              step={5}
              value={missingPct}
              onChange={(e) => setMissingPct(Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Road Fail ({roadFailurePct}%)</label>
            <input
              type="range"
              min={0}
              max={60}
              step={5}
              value={roadFailurePct}
              onChange={(e) => setRoadFailurePct(Number(e.target.value))}
              className="w-full"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Seed</label>
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value) || 1)}
              className="w-full px-2 py-1.5 bg-[#070B14] border border-slate-700 rounded text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">SA Iters</label>
            <input
              type="number"
              step={200}
              min={400}
              max={6000}
              value={saIters}
              onChange={(e) => setSaIters(Number(e.target.value) || 1000)}
              className="w-full px-2 py-1.5 bg-[#070B14] border border-slate-700 rounded text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Restarts</label>
            <input
              type="number"
              min={1}
              max={8}
              value={saRestarts}
              onChange={(e) => setSaRestarts(Number(e.target.value) || 2)}
              className="w-full px-2 py-1.5 bg-[#070B14] border border-slate-700 rounded text-xs font-mono text-white"
            />
          </div>
        </div>
      </div>

      {/* Q-Navigator Map & Strategy Selector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {computed.results.map((r) => (
                <button
                  key={r.algorithmId}
                  type="button"
                  onClick={() => setCompareAlg(r.algorithmId)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer whitespace-nowrap ${
                    compareAlg === r.algorithmId
                      ? r.algorithmId === 'qubo_sa'
                        ? 'bg-violet-500/20 border-violet-500/50 text-violet-200'
                        : 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                      : 'bg-[#0C1220] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {r.shortName}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer">
              <input type="checkbox" checked={animateAmbs} onChange={(e) => setAnimateAmbs(e.target.checked)} />
              Animate simulated movements
            </label>
          </div>

          <RaichurMap
            network={computed.scenario.roadNetwork}
            hospitals={computed.scenario.observedHospitals}
            incidents={computed.scenario.incidents}
            routes={mapOverlays.routes}
            ambulances={mapOverlays.ambs}
            animateAmbulances={animateAmbs}
            heightClass="h-[420px]"
            forceOffline={offlineTiles}
          />
          <p className="text-[11px] text-slate-400">
            All ambulance trajectories and facility allocations shown are simulated research outputs.
          </p>
        </div>

        {/* Hospital Load Before vs After */}
        <div className="lg:col-span-4 p-4 bg-[#0C1220] border border-slate-800 rounded-lg flex flex-col gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Hospital Load Comparison</h3>
            <p className="text-xs text-slate-400">Nearest Heuristic vs {activeResult.shortName} vs Capacity</p>
          </div>
          <div className="flex-1 min-h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={loadData} layout="vertical" margin={{ left: 10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis type="number" stroke="#94A3B8" fontSize={11} />
                <YAxis type="category" dataKey="name" width={88} stroke="#94A3B8" fontSize={10} />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#1E293B', fontSize: 11 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="capacity" name="Capacity" fill="#334155" />
                <Bar dataKey="nearestLoad" name="Nearest" fill="#EF4444" />
                <Bar dataKey="selectedLoad" name={activeResult.shortName} fill="#8B5CF6" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {!activeResult.feasibility.isFeasible && (
            <div className="p-2.5 bg-rose-500/10 border border-rose-500/35 rounded text-[11px] text-rose-300 flex items-start gap-2">
              <TriangleAlert className="w-4 h-4 shrink-0" />
              <span>
                Infeasible: {activeResult.feasibility.capacityViolations} capacity violation(s),{' '}
                {activeResult.feasibility.ineligibleAssignments} ineligible assignment(s).
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Full Side-by-Side Benchmarking Table */}
      <div className="overflow-x-auto bg-[#0C1220] border border-slate-800 rounded-lg">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800">
              <th className="text-left p-3 font-medium">Algorithm</th>
              <th className="text-right p-2 font-medium">Mean Access</th>
              <th className="text-right p-2 font-medium">Penalised*</th>
              <th className="text-right p-2 font-medium">Max Wait</th>
              <th className="text-right p-2 font-medium">2° Transfers</th>
              <th className="text-right p-2 font-medium">Unresolved</th>
              <th className="text-right p-2 font-medium">Cap. Viol.</th>
              <th className="text-right p-2 font-medium">Util. %</th>
              <th className="text-center p-2 font-medium">Feasible</th>
              <th className="text-right p-3 font-medium">Runtime</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
            {computed.results.map((r) => (
              <tr
                key={r.algorithmId}
                onClick={() => setCompareAlg(r.algorithmId)}
                className={`cursor-pointer ${
                  compareAlg === r.algorithmId ? 'bg-violet-500/10' : 'hover:bg-slate-800/30'
                }`}
              >
                <td className="p-3 font-sans font-medium text-slate-200">{r.algorithmName}</td>
                <td className="p-2 text-right text-slate-300">{r.meanTreatmentAccessMin}m</td>
                <td className="p-2 text-right text-white font-semibold">{r.meanPenalisedAccessMin}m</td>
                <td className="p-2 text-right text-slate-300">{r.maxWaitTimeMin}m</td>
                <td className="p-2 text-right text-amber-300">{r.secondaryTransferCount} ({r.secondaryTransferRate}%)</td>
                <td className="p-2 text-right text-slate-300">{r.unresolvedCount} ({r.unresolvedRate}%)</td>
                <td className={`p-2 text-right ${r.feasibility.capacityViolations > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {r.feasibility.capacityViolations}
                </td>
                <td className="p-2 text-right text-slate-300">{r.utilisationRate}%</td>
                <td className={`p-2 text-center font-sans ${r.feasibility.isFeasible ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {r.feasibility.isFeasible ? 'Yes' : 'No'}
                </td>
                <td className="p-3 text-right text-slate-400">{r.runtimeMs} ms</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="px-3 py-2 text-[11px] text-slate-500 border-t border-slate-800">
          *Penalised mean includes unresolved cases at {DEFAULT_UNCERTAINTY_PARAMS.unresolvedPenaltyMin} min-eq so unresolved victims are never silently excluded to inflate performance.
          Notice: On linearised objectives, Classical Min-Cost Flow finds the exact global minimum deterministically.
        </div>
      </div>

      {/* Step-by-step Allocation Rationale */}
      <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg">
        <h3 className="text-sm font-semibold text-white mb-3">
          Allocation Rationale — {activeResult.algorithmName} (first 10 victims)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
          {activeResult.assignments.slice(0, 10).map((asg) => (
            <div key={asg.patientId} className="p-2.5 bg-[#070B14] border border-slate-800 rounded flex justify-between gap-3">
              <div>
                <span className="font-mono text-cyan-300">{asg.patientId}</span>
                <span className="text-slate-500 mx-1.5">→</span>
                <span className={asg.hospitalId ? 'text-white font-medium' : 'text-amber-400 font-medium'}>
                  {asg.hospitalId ?? 'UNRESOLVED'}
                </span>
                {asg.ambulanceId && <span className="text-slate-500 ml-1.5 font-mono">({asg.ambulanceId})</span>}
                <div className="text-[11px] text-slate-400 mt-0.5">{asg.reason}</div>
              </div>
              <div className="font-mono tabular-nums text-slate-300 whitespace-nowrap">
                {asg.observedExpectedCostMin.toFixed(1)}m
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
