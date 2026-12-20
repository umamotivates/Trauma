import React, { useMemo } from 'react';
import { ArrowRight, Compass, Cpu, Network, Presentation, ShieldAlert, Sliders } from 'lucide-react';
import {
  solveClassicalMinCostFlow,
  solveNearestHospital,
} from '../engines/ClassicalAllocationSolver';
import { generateScenario } from '../engines/ScenarioGenerator';
import { solveWithQUBOSA } from '../engines/SimulatedAnnealingSolver';
import { DEFAULT_UNCERTAINTY_PARAMS } from '../engines/UncertaintyModel';
import { AppModuleId, HospitalProfile, RoadNetwork } from '../engines/types';
import { RaichurMap } from './RaichurMap';

interface LandingViewProps {
  network: RoadNetwork;
  hospitals: HospitalProfile[];
  onNavigate: (module: AppModuleId) => void;
  offlineTiles: boolean;
}

export const LandingView: React.FC<LandingViewProps> = ({
  network,
  hospitals,
  onNavigate,
  offlineTiles,
}) => {
  // Compute real live baseline metrics on a reproducible 20-victim, 10-hospital Raichur seed
  const previewData = useMemo(() => {
    const scenario = generateScenario({
      preset: 'multiple_simultaneous',
      seed: 2026,
      victimCount: 20,
      hospitalCount: 10,
      ambulanceCount: 10,
      baseHospitals: hospitals,
      baseNetwork: network,
      missingData: { missingCapabilityPct: 20, missingReadinessPct: 15 },
    });
    const nearest = solveNearestHospital(scenario, DEFAULT_UNCERTAINTY_PARAMS);
    const flow = solveClassicalMinCostFlow(scenario, DEFAULT_UNCERTAINTY_PARAMS);
    const qubo = solveWithQUBOSA(scenario, DEFAULT_UNCERTAINTY_PARAMS, {
      initialTemp: 240,
      finalTemp: 0.5,
      coolingRate: 0.994,
      iterationsPerRestart: 900,
      restarts: 2,
      seed: 2026,
      penaltyAssign: 420,
      penaltyCapacity: 320,
      penaltyUnresolved: 180,
    });
    return { scenario, nearest, flow, qubo };
  }, [hospitals, network]);

  const confirmedCount = hospitals.filter((h) => h.readinessState === 'confirmed').length;
  const unknownCount = hospitals.filter((h) => h.readinessState === 'unknown').length;
  const unavailableCount = hospitals.filter((h) => h.readinessState === 'unavailable').length;

  return (
    <div className="space-y-8">
      {/* Hero Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between gap-6 py-2">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>IIT Madras Road Safety Hackathon</span>
              <span aria-hidden="true">·</span>
              <span>Powered by GenAI Pioneer</span>
              <span aria-hidden="true">·</span>
              <span>Raichur District, Karnataka</span>
            </div>

            <div className="space-y-2">
              <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight text-white leading-[1.08]">
                TRAUMAROUTE Q
              </h1>
              <p className="text-sm sm:text-base font-medium tracking-wide text-cyan-400">
                Hybrid Classical–Quantum-Inspired Emergency Intelligence
              </p>
            </div>

            <p className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
              Beyond the Nearest Hospital — Towards the Right Treatment, at the Right Time.
              A reproducible computational platform investigating uncertainty-aware routing and
              QUBO-based resource allocation when citizen registration, live bed feeds, and
              network connectivity are unavailable.
            </p>
          </div>

          {/* Primary Operational Modes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('individual_navigator')}
              className="group text-left p-5 bg-[#0C1220] hover:bg-[#111A2E] border border-cyan-500/35 hover:border-cyan-400 rounded-lg transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-mono text-cyan-400">MODE 1</span>
                <ArrowRight className="w-4 h-4 text-cyan-400 transition-transform group-hover:translate-x-1" />
              </div>
              <h2 className="text-lg font-semibold text-white">Individual Emergency Navigation</h2>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                Compare nearest hospital, nearest eligible trauma centre, and uncertainty-aware
                direct vs stabilisation-first transport.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('mass_casualty')}
              className="group text-left p-5 bg-[#0C1220] hover:bg-[#111A2E] border border-violet-500/35 hover:border-violet-400 rounded-lg transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-mono text-violet-400">MODE 2</span>
                <ArrowRight className="w-4 h-4 text-violet-400 transition-transform group-hover:translate-x-1" />
              </div>
              <h2 className="text-lg font-semibold text-white">Mass-Casualty Resource Optimisation</h2>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                Allocate 1–100 victims across limited hospitals &amp; ambulances using Min-Cost Flow
                and QUBO simulated annealing.
              </p>
            </button>
          </div>

          {/* Secondary Lab & Presentation Entries */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('quantum_lab')}
              className="flex items-center gap-2 px-4 py-2.5 bg-violet-600/15 hover:bg-violet-600/25 border border-violet-500/40 rounded-md text-xs font-medium text-violet-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Cpu className="w-4 h-4" /> Quantum Research Laboratory
            </button>
            <button
              type="button"
              onClick={() => onNavigate('presentation_mode')}
              className="flex items-center gap-2 px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 border border-cyan-400/50 rounded-md text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Presentation className="w-4 h-4" /> Launch Jury Demo
            </button>
            <button
              type="button"
              onClick={() => onNavigate('monte_carlo')}
              className="flex items-center gap-2 px-4 py-2.5 bg-transparent hover:bg-slate-800/60 border border-slate-700 rounded-md text-xs font-medium text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sliders className="w-4 h-4 text-slate-400" /> Run Monte Carlo Benchmark
            </button>
          </div>
        </div>

        {/* Live Raichur Preview Map */}
        <div className="lg:col-span-5 flex flex-col gap-2">
          <RaichurMap
            network={network}
            hospitals={hospitals}
            incidents={previewData.scenario.incidents}
            heightClass="h-[340px] lg:h-full min-h-[340px]"
            forceOffline={offlineTiles}
          />
          <p className="text-[11px] text-slate-400">
            Live Raichur graph: {network.nodes.length} nodes · {network.edges.length} road segments ·{' '}
            {confirmedCount} confirmed / {unknownCount} unknown / {unavailableCount} unavailable
            synthetic facilities.
          </p>
        </div>
      </section>

      {/* Computed Baseline Snapshot (NO hardcoded metrics) */}
      <section className="border-t border-slate-800 pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <h3 className="text-base font-semibold text-white">
            Computed Baseline Check (Seed 2026 · 20 Victims · 10 Hospitals · 20% Missing Data)
          </h3>
          <span className="text-xs text-slate-400">
            Calculated live in browser · Unverified synthetic hospital profiles
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg">
            <div className="text-xs text-slate-400 mb-1">Nearest Hospital (Baseline A)</div>
            <div className="text-2xl font-mono font-semibold text-rose-400 tabular-nums">
              {previewData.nearest.meanPenalisedAccessMin}
              <span className="text-xs text-slate-400 ml-1">min</span>
            </div>
            <div className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
              {previewData.nearest.secondaryTransferRate}% 2° transfer ·{' '}
              {previewData.nearest.feasibility.capacityViolations} cap. violations
            </div>
          </div>

          <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg">
            <div className="text-xs text-slate-400 mb-1">Classical Min-Cost Flow (Baseline D)</div>
            <div className="text-2xl font-mono font-semibold text-cyan-400 tabular-nums">
              {previewData.flow.meanPenalisedAccessMin}
              <span className="text-xs text-slate-400 ml-1">min</span>
            </div>
            <div className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
              {previewData.flow.secondaryTransferRate}% 2° transfer ·{' '}
              {previewData.flow.unresolvedCount} unresolved
            </div>
          </div>

          <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg">
            <div className="text-xs text-slate-400 mb-1">QUBO + Simulated Annealing (Method E)</div>
            <div className="text-2xl font-mono font-semibold text-violet-400 tabular-nums">
              {previewData.qubo.benchmark.meanPenalisedAccessMin}
              <span className="text-xs text-slate-400 ml-1">min</span>
            </div>
            <div className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
              {previewData.qubo.qubo.variables.length} QUBO vars ·{' '}
              {previewData.qubo.benchmark.feasibility.isFeasible ? 'Feasible' : 'Infeasible'}
            </div>
          </div>

          <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg">
            <div className="text-xs text-slate-400 mb-1">Zero-Dependency Design</div>
            <div className="text-2xl font-mono font-semibold text-emerald-400 tabular-nums">
              0
              <span className="text-xs text-slate-400 ml-1">user accounts</span>
            </div>
            <div className="text-xs text-slate-400 mt-1">
              No citizen QR · No crowdsourcing · Offline ready
            </div>
          </div>
        </div>
      </section>

      {/* Module Quick Grid */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-slate-800 pt-6">
        <button
          type="button"
          onClick={() => onNavigate('road_network')}
          className="text-left p-4 bg-[#0C1220] hover:bg-[#111A2E] border border-slate-800 hover:border-slate-700 rounded-lg transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 text-cyan-400 text-sm font-medium mb-1">
            <Network className="w-4 h-4" /> Geospatial Road Network
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Toggle closures &amp; flooding, run Dijkstra vs A*, inspect alternatives, export GeoJSON.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('missing_data_lab')}
          className="text-left p-4 bg-[#0C1220] hover:bg-[#111A2E] border border-slate-800 hover:border-slate-700 rounded-lg transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 text-amber-400 text-sm font-medium mb-1">
            <ShieldAlert className="w-4 h-4" /> Missing Data Stress-Test Lab
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Sweep 0–100% missing capability &amp; readiness data against isolated ground truth.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('hospitals')}
          className="text-left p-4 bg-[#0C1220] hover:bg-[#111A2E] border border-slate-800 hover:border-slate-700 rounded-lg transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 text-emerald-400 text-sm font-medium mb-1">
            <Compass className="w-4 h-4" /> Hospital Capability Matrix
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Edit 18 synthetic profiles across Confirmed / Unknown / Unavailable states. Import CSV/JSON.
          </p>
        </button>
      </section>
    </div>
  );
};
