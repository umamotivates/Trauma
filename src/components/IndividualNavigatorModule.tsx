import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Info, TriangleAlert } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { buildTravelTimeLookup } from '../engines/ClassicalRoutingEngine';
import { CAPABILITY_LABELS, INJURY_PROFILES } from '../engines/HospitalCapabilityEngine';
import {
  DEFAULT_UNCERTAINTY_PARAMS,
  evaluateDestination,
  runSensitivitySweep,
} from '../engines/UncertaintyModel';
import {
  DestinationScoreBreakdown,
  HospitalProfile,
  InjuryCategory,
  Patient,
  RoadNetwork,
  UncertaintyParameters,
} from '../engines/types';
import { SeededRNG } from '../engines/rng';
import { MapRouteOverlay, RaichurMap } from './RaichurMap';

interface IndividualNavigatorModuleProps {
  network: RoadNetwork;
  hospitals: HospitalProfile[];
  offlineTiles: boolean;
}

export const IndividualNavigatorModule: React.FC<IndividualNavigatorModuleProps> = ({
  network,
  hospitals,
  offlineTiles,
}) => {
  const [accidentNodeId, setAccidentNodeId] = useState('sirwar');
  const [injuryCategory, setInjuryCategory] = useState<InjuryCategory>('head_trauma_tbi');
  const [responseDelayMin, setResponseDelayMin] = useState(8);
  const [missingPct, setMissingPct] = useState(20);
  const [lambdaU, setLambdaU] = useState(DEFAULT_UNCERTAINTY_PARAMS.uncertaintyPenaltyWeight);
  const [unknownPrior, setUnknownPrior] = useState(DEFAULT_UNCERTAINTY_PARAMS.unknownReadyProb);
  const [allowStabilisationFirst, setAllowStabilisationFirst] = useState(true);
  const [seed, setSeed] = useState(104);
  const [mathExpanded, setMathExpanded] = useState(false);

  const accidentNode = network.nodes.find((n) => n.id === accidentNodeId) ?? network.nodes[0];
  const injuryProfile = INJURY_PROFILES[injuryCategory];

  const evaluation = useMemo(() => {
    const rng = new SeededRNG(seed);
    // Apply missing data mask to create observed view without mutating base profiles
    const observedHospitals: HospitalProfile[] = hospitals.map((h) => {
      const caps = { ...h.capabilities };
      for (const k of Object.keys(caps) as (keyof typeof caps)[]) {
        if (rng.chance(missingPct / 100)) {
          caps[k] = 'unknown';
        }
      }
      const readinessState = rng.chance((missingPct * 0.7) / 100) ? 'unknown' : h.readinessState;
      return { ...h, capabilities: caps, readinessState };
    });

    const patient: Patient = {
      id: 'P_SINGLE',
      label: 'Unidentified Victim',
      incidentId: 'INC_SINGLE',
      nodeId: accidentNode.id,
      lat: accidentNode.lat,
      lng: accidentNode.lng,
      injuryCategory,
      requiredCapabilities: injuryProfile.requiredCapabilities.slice(),
      priority: injuryProfile.priority,
      responseDelayMin,
      requiresStabilisationFirst: false,
    };

    const hNodes = Array.from(new Set(observedHospitals.map((h) => h.nodeId)));
    const travelLookup = buildTravelTimeLookup(network, [accidentNode.id], hNodes);
    const hospLookup = buildTravelTimeLookup(network, hNodes, hNodes);

    const hospTransferMatrix: Record<string, Record<string, number>> = {};
    for (const h1 of observedHospitals) {
      hospTransferMatrix[h1.id] = {};
      for (const h2 of observedHospitals) {
        const r = hospLookup[h1.nodeId]?.[h2.nodeId];
        hospTransferMatrix[h1.id][h2.id] = r?.found ? r.travelTimeMin : 95;
      }
    }

    const params: UncertaintyParameters = {
      ...DEFAULT_UNCERTAINTY_PARAMS,
      uncertaintyPenaltyWeight: lambdaU,
      unknownReadyProb: unknownPrior,
      allowStabilisationFirst,
    };

    const routesByHosp: Record<string, typeof travelLookup[string][string]> = {};
    const scores: DestinationScoreBreakdown[] = observedHospitals.map((h) => {
      const route = travelLookup[accidentNode.id][h.nodeId];
      routesByHosp[h.id] = route;
      return evaluateDestination(patient, h, route, observedHospitals, params, hospTransferMatrix);
    });

    // Algorithm A — Nearest reachable hospital
    const algoA = scores
      .filter((s) => s.route.found)
      .slice()
      .sort((a, b) => a.travelTimeMin - b.travelTimeMin)[0] ?? null;

    // Algorithm B — Nearest suitable trauma centre (known eligible direct)
    const algoB = scores
      .filter((s) => s.eligibleDirect)
      .slice()
      .sort((a, b) => a.travelTimeMin - b.travelTimeMin)[0] ?? null;

    // Algorithm C — Uncertainty-aware emergency navigation (direct or permitted stabilisation-first)
    const algoC = scores
      .filter((s) => s.eligibleDirect || (allowStabilisationFirst && s.eligibleStabilisationFirst))
      .slice()
      .sort((a, b) => a.expectedTotalCostMin - b.expectedTotalCostMin)[0] ?? null;

    const ranked = scores.slice().sort((a, b) => {
      const rankPath = (p: DestinationScoreBreakdown['pathway']) =>
        p === 'direct' ? 0 : p === 'stabilisation_first' ? 1 : 2;
      if (rankPath(a.pathway) !== rankPath(b.pathway)) return rankPath(a.pathway) - rankPath(b.pathway);
      return a.expectedTotalCostMin - b.expectedTotalCostMin;
    });

    const sensitivity = runSensitivitySweep(patient, observedHospitals, routesByHosp, params, hospTransferMatrix);
    const topIds = ranked
      .filter((r) => r.eligibleDirect)
      .slice(0, 4)
      .map((r) => r.hospitalId);

    const sensitivityChart = sensitivity.map((pt) => {
      const row: Record<string, number> = { lambda: pt.lambda };
      for (const id of topIds) {
        if (pt.scores[id] !== undefined) row[id] = pt.scores[id];
      }
      return row;
    });

    return {
      observedHospitals,
      algoA,
      algoB,
      algoC,
      ranked,
      sensitivityChart,
      topIds,
    };
  }, [
    network,
    hospitals,
    accidentNode,
    injuryCategory,
    injuryProfile,
    responseDelayMin,
    missingPct,
    lambdaU,
    unknownPrior,
    allowStabilisationFirst,
    seed,
  ]);

  const routeOverlays: MapRouteOverlay[] = [];
  if (evaluation.algoA?.route.found) {
    routeOverlays.push({
      id: 'algoA',
      label: `Alg A (Nearest): ${evaluation.algoA.hospitalName} (${evaluation.algoA.travelTimeMin} min)`,
      coordinates: evaluation.algoA.route.coordinates,
      color: '#EF4444',
      dashed: true,
      weight: 3,
    });
  }
  if (evaluation.algoB?.route.found && evaluation.algoB.hospitalId !== evaluation.algoA?.hospitalId) {
    routeOverlays.push({
      id: 'algoB',
      label: `Alg B (Nearest Eligible): ${evaluation.algoB.hospitalName} (${evaluation.algoB.travelTimeMin} min)`,
      coordinates: evaluation.algoB.route.coordinates,
      color: '#F59E0B',
      dashed: true,
      weight: 3,
    });
  }
  if (evaluation.algoC?.route.found) {
    routeOverlays.push({
      id: 'algoC',
      label: `Alg C (Uncertainty-Aware): ${evaluation.algoC.hospitalName} (${evaluation.algoC.expectedTotalCostMin} min-eq)`,
      coordinates: evaluation.algoC.route.coordinates,
      color: '#06B6D4',
      weight: 4.5,
      animate: true,
    });
  }

  // Timeline comparison values (Algo A worst-case transfer vs Algo C direct)
  const aRef = evaluation.algoA;
  const cRef = evaluation.algoC;
  const aTransferTotal = aRef
    ? responseDelayMin + aRef.travelTimeMin + aRef.prepDelayMin + (aRef.unavailableCapabilities.length > 0 ? aRef.expectedReferralDelayMin + aRef.expectedSecondaryTravelMin : 0)
    : 0;
  const timelineMax = Math.max(120, aTransferTotal + 10, cRef ? cRef.expectedTotalCostMin + 10 : 0);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-4">
        <div className="text-xs font-mono text-cyan-400 mb-1">MODE 1</div>
        <h2 className="text-2xl font-semibold text-white">Individual Emergency Navigator</h2>
        <p className="text-sm text-slate-400 mt-1">
          No citizen registration or patient QR required. Compare Nearest Hospital (A), Nearest Eligible Trauma Centre (B),
          and Uncertainty-Aware Navigation (C) for an unidentified road accident victim.
        </p>
      </div>

      {/* Controls Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-4 p-4 bg-[#0C1220] border border-slate-800 rounded-lg">
          <h3 className="text-sm font-semibold text-white">Incident Parameters</h3>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Accident Location (or click map node)</label>
            <select
              value={accidentNodeId}
              onChange={(e) => setAccidentNodeId(e.target.value)}
              className="w-full px-2.5 py-2 bg-[#070B14] border border-slate-700 rounded-md text-xs text-slate-200"
            >
              {network.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name} ({n.taluk})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Simulated Injury Category</label>
            <select
              value={injuryCategory}
              onChange={(e) => setInjuryCategory(e.target.value as InjuryCategory)}
              className="w-full px-2.5 py-2 bg-[#070B14] border border-slate-700 rounded-md text-xs text-slate-200"
            >
              {Object.values(INJURY_PROFILES).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-400 mt-1.5">
              Required: {injuryProfile.requiredCapabilities.map((c) => CAPABILITY_LABELS[c]).join(' · ')}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Response Delay</span>
                <span className="font-mono text-slate-200 tabular-nums">{responseDelayMin}m</span>
              </div>
              <input
                type="range"
                min={2}
                max={30}
                value={responseDelayMin}
                onChange={(e) => setResponseDelayMin(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Missing Data</span>
                <span className="font-mono text-amber-300 tabular-nums">{missingPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={95}
                step={5}
                value={missingPct}
                onChange={(e) => setMissingPct(Number(e.target.value))}
                className="w-full"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Penalty λᵤ</span>
                <span className="font-mono text-slate-200 tabular-nums">{lambdaU}</span>
              </div>
              <input
                type="range"
                min={0}
                max={64}
                step={4}
                value={lambdaU}
                onChange={(e) => setLambdaU(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Unknown Prior</span>
                <span className="font-mono text-slate-200 tabular-nums">{unknownPrior.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.65}
                step={0.05}
                value={unknownPrior}
                onChange={(e) => setUnknownPrior(Number(e.target.value))}
                className="w-full"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={allowStabilisationFirst}
                onChange={(e) => setAllowStabilisationFirst(e.target.checked)}
                className="rounded border-slate-600"
              />
              Allow stabilisation-first pathway
            </label>
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value) || 1)}
              aria-label="Random seed"
              className="w-20 px-2 py-1 bg-[#070B14] border border-slate-700 rounded text-xs font-mono text-slate-200"
              title="Reproducible mask seed"
            />
          </div>

          {evaluation.algoC?.requiresVerification && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/35 rounded-md text-xs text-amber-200 flex items-start gap-2">
              <TriangleAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <strong>Verification / Escalation Required:</strong> Essential hospital capabilities or
                readiness remain unknown under {missingPct}% missing data. Human clinician confirmation
                is required prior to any real-world decision.
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-8 space-y-4">
          {/* 3-Algorithm Comparison Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              { tag: 'Algorithm A', label: 'Nearest Hospital', res: evaluation.algoA, accent: 'border-rose-500/40', text: 'text-rose-400' },
              { tag: 'Algorithm B', label: 'Nearest Eligible Trauma', res: evaluation.algoB, accent: 'border-amber-500/40', text: 'text-amber-400' },
              { tag: 'Algorithm C', label: 'Uncertainty-Aware', res: evaluation.algoC, accent: 'border-cyan-500/50', text: 'text-cyan-400' },
            ].map(({ tag, label, res, accent, text }) => (
              <div key={tag} className={`p-3.5 bg-[#0C1220] border ${accent} rounded-lg`}>
                <div className={`text-[11px] font-mono ${text}`}>{tag} · {label}</div>
                <div className="text-sm font-semibold text-white mt-1 truncate">
                  {res ? res.hospitalName.replace(' (Synthetic)', '') : 'No feasible match'}
                </div>
                {res && (
                  <div className="mt-2 space-y-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                    <div>Travel: <span className="text-slate-200">{res.travelTimeMin} min</span></div>
                    <div>Exp. Cost: <span className="text-white">{res.expectedTotalCostMin} min-eq</span></div>
                    <div>Fail Risk: <span className="text-slate-200">{Math.round(res.failureProbability * 100)}%</span> · Unc: {Math.round(res.uncertaintyExposure * 100)}%</div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <RaichurMap
            network={network}
            hospitals={evaluation.observedHospitals}
            incidents={[
              {
                id: 'inc',
                label: accidentNode.name,
                nodeId: accidentNode.id,
                lat: accidentNode.lat,
                lng: accidentNode.lng,
                victimCount: 1,
                type: 'single_rural_accident',
              },
            ]}
            routes={routeOverlays}
            selectedNodeId={accidentNodeId}
            onNodeClick={setAccidentNodeId}
            heightClass="h-[360px]"
            forceOffline={offlineTiles}
          />
        </div>
      </div>

      {/* Animated Direct vs Secondary Transfer Timeline */}
      {aRef && cRef && (
        <div className="p-5 bg-[#0C1220] border border-slate-800 rounded-lg space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              Timeline Comparison: Nearest Facility (Risk of Secondary Transfer) vs Uncertainty-Aware Pathway
            </h3>
            <span className="text-[11px] text-slate-400 font-mono">Scale: 0 – {Math.round(timelineMax)} min</span>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between text-slate-300 mb-1">
                <span>Algorithm A ({aRef.hospitalName.replace(' (Synthetic)', '')})</span>
                <span className="font-mono tabular-nums text-rose-300">{aTransferTotal.toFixed(1)} min total</span>
              </div>
              <div className="w-full h-6 bg-[#070B14] rounded overflow-hidden flex border border-slate-800">
                <div style={{ width: `${(responseDelayMin / timelineMax) * 100}%` }} className="bg-slate-600 flex items-center justify-center text-[10px] text-white" title="Response delay">Resp</div>
                <div style={{ width: `${(aRef.travelTimeMin / timelineMax) * 100}%` }} className="bg-rose-600/80 flex items-center justify-center text-[10px] text-white" title="Primary travel">T1</div>
                <div style={{ width: `${(aRef.prepDelayMin / timelineMax) * 100}%` }} className="bg-amber-600/80 flex items-center justify-center text-[10px] text-white" title="Prep">P</div>
                {aRef.unavailableCapabilities.length > 0 && (
                  <>
                    <div style={{ width: `${(aRef.expectedReferralDelayMin / timelineMax) * 100}%` }} className="bg-rose-500 flex items-center justify-center text-[10px] text-white" title="Referral delay">Ref</div>
                    <div style={{ width: `${(aRef.expectedSecondaryTravelMin / timelineMax) * 100}%` }} className="bg-red-700 flex items-center justify-center text-[10px] text-white" title="Secondary transfer">T2</div>
                  </>
                )}
              </div>
            </div>

            <div>
              <div className="flex justify-between text-slate-300 mb-1">
                <span>Algorithm C ({cRef.hospitalName.replace(' (Synthetic)', '')} · {cRef.pathway})</span>
                <span className="font-mono tabular-nums text-cyan-300">
                  {(responseDelayMin + cRef.travelTimeMin + cRef.prepDelayMin + cRef.expectedReferralDelayMin + cRef.expectedSecondaryTravelMin).toFixed(1)} min expected
                </span>
              </div>
              <div className="w-full h-6 bg-[#070B14] rounded overflow-hidden flex border border-slate-800">
                <div style={{ width: `${(responseDelayMin / timelineMax) * 100}%` }} className="bg-slate-600 flex items-center justify-center text-[10px] text-white" title="Response delay">Resp</div>
                <div style={{ width: `${(cRef.travelTimeMin / timelineMax) * 100}%` }} className="bg-cyan-600 flex items-center justify-center text-[10px] text-white" title="Primary travel">T1</div>
                <div style={{ width: `${(cRef.prepDelayMin / timelineMax) * 100}%` }} className="bg-emerald-600/80 flex items-center justify-center text-[10px] text-white" title="Prep">P</div>
                {(cRef.expectedReferralDelayMin + cRef.expectedSecondaryTravelMin) > 1 && (
                  <div
                    style={{ width: `${((cRef.expectedReferralDelayMin + cRef.expectedSecondaryTravelMin) / timelineMax) * 100}%` }}
                    className="bg-amber-600/60 flex items-center justify-center text-[10px] text-white"
                    title="Expected residual referral/transfer delay"
                  >
                    Exp. Risk
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Expandable Mathematical Explanation & Sensitivity Analysis */}
      <div className="bg-[#0C1220] border border-slate-800 rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setMathExpanded((v) => !v)}
          className="w-full flex items-center justify-between px-5 py-3.5 text-left hover:bg-slate-800/30 cursor-pointer"
        >
          <span className="flex items-center gap-2 text-sm font-semibold text-white">
            <Info className="w-4 h-4 text-cyan-400" />
            Mathematical Objective Function &amp; Sensitivity Analysis
          </span>
          {mathExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </button>

        {mathExpanded && (
          <div className="px-5 pb-5 pt-2 border-t border-slate-800 space-y-5">
            <div className="p-3.5 bg-[#070B14] border border-slate-800 rounded-md font-mono text-xs text-cyan-200 overflow-x-auto">
              C(i, j) = T_resp + T_travel(i, j) + D_prep(j) + P_fail(i, j) · (D_ref(j) + T_sec(j, b*)) + λᵤ · U(i, j)
              <div className="text-[11px] text-slate-400 mt-1.5">
                where P_fail(i, j) = 1 − P_overall(j) · ∏_&#123;k ∈ R_i&#125; P_ready(j, k) · Uncalibrated research priors: confirmed={DEFAULT_UNCERTAINTY_PARAMS.confirmedReadyProb}, unknown={unknownPrior}.
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-7 h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={evaluation.sensitivityChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis dataKey="lambda" stroke="#94A3B8" fontSize={11} label={{ value: 'Uncertainty Penalty Weight λᵤ', position: 'insideBottom', offset: -4, fill: '#94A3B8', fontSize: 11 }} />
                    <YAxis stroke="#94A3B8" fontSize={11} />
                    <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#1E293B', fontSize: 11 }} />
                    {evaluation.topIds.map((id, i) => (
                      <Line
                        key={id}
                        type="monotone"
                        dataKey={id}
                        stroke={['#06B6D4', '#8B5CF6', '#10B981', '#F59E0B'][i % 4]}
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="lg:col-span-5 text-xs text-slate-300 space-y-2 leading-relaxed">
                <p>
                  This sensitivity sweep evaluates how expected destination costs shift as risk aversion
                  <span className="font-mono text-cyan-300"> λᵤ </span> increases from 0 to 64 minutes-equivalent.
                </p>
                <p className="text-slate-400">
                  Facilities with unconfirmed (unknown) capabilities or stale verification dates climb faster
                  than confirmed facilities, preventing accidental routing to high-uncertainty hospitals when
                  a verified alternative exists within reasonable travel range.
                </p>
                <p className="text-amber-300 text-[11px]">
                  Notice: All probabilities are uncalibrated synthetic assumptions, not clinically validated predictions.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Ranked Alternatives Table */}
      <div className="overflow-x-auto bg-[#0C1220] border border-slate-800 rounded-lg">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800">
              <th className="text-left p-3 font-medium">Destination (Synthetic)</th>
              <th className="text-left p-2 font-medium">Pathway</th>
              <th className="text-right p-2 font-medium">Travel</th>
              <th className="text-right p-2 font-medium">Prep</th>
              <th className="text-right p-2 font-medium">Exp. Ref+2°</th>
              <th className="text-right p-2 font-medium">Unc. Pen</th>
              <th className="text-right p-2 font-medium">Total Cost</th>
              <th className="text-right p-2 font-medium">10–90% Int.</th>
              <th className="text-left p-3 font-medium">Notes / Warnings</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {evaluation.ranked.slice(0, 12).map((row) => (
              <tr key={row.hospitalId} className="hover:bg-slate-800/30">
                <td className="p-3">
                  <div className="font-medium text-slate-200">{row.hospitalName.replace(' (Synthetic)', '')}</div>
                  <div className="text-[11px] text-slate-500 font-mono">{row.hospitalId} · {row.traumaLevel}</div>
                </td>
                <td className="p-2 capitalize">
                  <span className={row.pathway === 'direct' ? 'text-emerald-400' : row.pathway === 'stabilisation_first' ? 'text-amber-400' : 'text-rose-400'}>
                    {row.pathway.replace('_', '-')}
                  </span>
                </td>
                <td className="p-2 text-right font-mono tabular-nums text-slate-300">{row.travelTimeMin.toFixed(1)}m</td>
                <td className="p-2 text-right font-mono tabular-nums text-slate-400">{row.prepDelayMin}m</td>
                <td className="p-2 text-right font-mono tabular-nums text-slate-300">
                  {(row.expectedReferralDelayMin + row.expectedSecondaryTravelMin).toFixed(1)}m
                </td>
                <td className="p-2 text-right font-mono tabular-nums text-amber-300">{row.uncertaintyPenaltyMin.toFixed(1)}m</td>
                <td className="p-2 text-right font-mono tabular-nums font-semibold text-white">{row.expectedTotalCostMin.toFixed(1)}</td>
                <td className="p-2 text-right font-mono tabular-nums text-slate-400">
                  {row.intervalLowMin.toFixed(0)}–{row.intervalHighMin.toFixed(0)}m
                </td>
                <td className="p-3 text-[11px] text-slate-400 max-w-xs">
                  {row.missingDataWarnings[0] ?? row.eligibilityReason}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
