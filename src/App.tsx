import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Building2,
  Compass,
  Cpu,
  FileText,
  Layers,
  Map as MapIcon,
  Menu,
  Presentation,
  ShieldAlert,
  WifiOff,
  X,
} from 'lucide-react';
import { DEFAULT_SYNTHETIC_HOSPITALS, cloneHospitals } from './engines/HospitalCapabilityEngine';
import { runAllBenchmarksOnScenario } from './engines/MonteCarloEngine';
import { cloneNetwork, createDefaultRaichurNetwork } from './engines/RoadNetworkEngine';
import { generateScenario } from './engines/ScenarioGenerator';
import { DEFAULT_UNCERTAINTY_PARAMS } from './engines/UncertaintyModel';
import {
  AllocationBenchmarkResult,
  AppModuleId,
  HospitalProfile,
  MonteCarloResult,
  RoadNetwork,
  ScenarioData,
} from './engines/types';
import { AIAssistantModule } from './components/AIAssistantModule';
import { HospitalCapabilityModule } from './components/HospitalCapabilityModule';
import { IndividualNavigatorModule } from './components/IndividualNavigatorModule';
import { LandingView } from './components/LandingView';
import { MassCasualtyModule } from './components/MassCasualtyModule';
import { MissingDataLabModule } from './components/MissingDataLabModule';
import { MonteCarloBenchModule } from './components/MonteCarloBenchModule';
import { PresentationMode } from './components/PresentationMode';
import { QuantumLabModule } from './components/QuantumLabModule';
import { ReportGeneratorModule } from './components/ReportGeneratorModule';
import { RoadNetworkModule } from './components/RoadNetworkModule';

const STORAGE_HOSPITALS_KEY = 'traumaroute_q_hospitals_v1';

const NAV_ITEMS: { id: AppModuleId; label: string; group: 'Core' | 'Labs' | 'Research'; icon: typeof Compass }[] = [
  { id: 'command_centre', label: 'Command Centre', group: 'Core', icon: Compass },
  { id: 'individual_navigator', label: 'Individual Nav', group: 'Core', icon: Activity },
  { id: 'mass_casualty', label: 'Mass-Casualty / Q-Nav', group: 'Core', icon: Layers },
  { id: 'road_network', label: 'Road Network', group: 'Core', icon: MapIcon },
  { id: 'hospitals', label: 'Hospitals (18)', group: 'Core', icon: Building2 },
  { id: 'quantum_lab', label: 'Quantum Lab & QUBO', group: 'Labs', icon: Cpu },
  { id: 'missing_data_lab', label: 'Missing Data Lab', group: 'Labs', icon: ShieldAlert },
  { id: 'monte_carlo', label: 'Monte Carlo & Tests', group: 'Labs', icon: BarChart3 },
  { id: 'ai_assistant', label: 'Explainable AI', group: 'Research', icon: Bot },
  { id: 'report_generator', label: 'Research Report', group: 'Research', icon: FileText },
];

let _initialDemoCache: { scenario: ScenarioData; benchmarks: AllocationBenchmarkResult[] } | null = null;
function getInitialDemo(): { scenario: ScenarioData | null; benchmarks: AllocationBenchmarkResult[] } {
  if (_initialDemoCache) return _initialDemoCache;
  try {
    const scenario = generateScenario({
      preset: 'multiple_simultaneous',
      seed: 2026,
      victimCount: 20,
      hospitalCount: 10,
      ambulanceCount: 10,
      baseHospitals: cloneHospitals(DEFAULT_SYNTHETIC_HOSPITALS),
      baseNetwork: createDefaultRaichurNetwork(),
      missingData: { missingCapabilityPct: 20, missingReadinessPct: 15 },
    });
    const benchmarks = runAllBenchmarksOnScenario(
      scenario,
      ['nearest_hospital', 'nearest_eligible', 'greedy_uncertainty', 'classical_min_cost_flow', 'qubo_sa'],
      DEFAULT_UNCERTAINTY_PARAMS,
      { iterationsPerRestart: 2000, restarts: 3, seed: 2026 }
    );
    _initialDemoCache = { scenario, benchmarks };
    return _initialDemoCache;
  } catch {
    return { scenario: null, benchmarks: [] };
  }
}

export default function App() {
  const [activeModule, setActiveModule] = useState<AppModuleId>('command_centre');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [offlineTiles, setOfflineTiles] = useState(false);
  const [network, setNetwork] = useState<RoadNetwork>(() => createDefaultRaichurNetwork());

  const [hospitals, setHospitals] = useState<HospitalProfile[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_HOSPITALS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length >= 2) return parsed;
      }
    } catch {
      // Fallback cleanly to defaults
    }
    return cloneHospitals(DEFAULT_SYNTHETIC_HOSPITALS);
  });

  const [latestScenario, setLatestScenario] = useState<ScenarioData | null>(() => getInitialDemo().scenario);
  const [latestBenchmarks, setLatestBenchmarks] = useState<AllocationBenchmarkResult[]>(() => getInitialDemo().benchmarks);
  const [monteCarlo, setMonteCarlo] = useState<MonteCarloResult | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_HOSPITALS_KEY, JSON.stringify(hospitals));
    } catch {
      // Ignore storage quota errors
    }
  }, [hospitals]);

  const handleNavigate = (mod: AppModuleId) => {
    setActiveModule(mod);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (activeModule === 'presentation_mode') {
    return (
      <PresentationMode
        network={network}
        hospitals={hospitals}
        onExit={() => setActiveModule('command_centre')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-200 flex flex-col">
      {/* Persistent Research Safety Banner */}
      <div className="no-print bg-amber-500/10 border-b border-amber-500/25 px-4 py-1.5 text-center text-[11px] text-amber-200 tracking-wide">
        <strong>RESEARCH PROTOTYPE — NOT FOR REAL-WORLD CLINICAL OR EMERGENCY DISPATCH DECISIONS.</strong>
        <span className="hidden md:inline text-amber-300/80 ml-2">
          · Synthetic hospital data · Uncalibrated priors · Offline-capable
        </span>
      </div>

      {/* Top Header Bar (Clean 3-Zone Contract) */}
      <header className="no-print sticky top-0 z-40 h-14 px-4 sm:px-6 bg-[#070B14]/95 backdrop-blur border-b border-slate-800 flex items-center justify-between gap-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-1.5 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Toggle navigation"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('command_centre')}
            className="font-display font-semibold text-lg tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            TraumaRoute Q
          </button>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-400">
          <button
            type="button"
            onClick={() => handleNavigate('individual_navigator')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeModule === 'individual_navigator' ? 'text-cyan-400' : ''
            }`}
          >
            Individual Nav
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('mass_casualty')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeModule === 'mass_casualty' ? 'text-violet-400' : ''
            }`}
          >
            Mass-Casualty
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('quantum_lab')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeModule === 'quantum_lab' ? 'text-violet-400' : ''
            }`}
          >
            Quantum Lab
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('monte_carlo')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeModule === 'monte_carlo' ? 'text-cyan-400' : ''
            }`}
          >
            Benchmarks
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('report_generator')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeModule === 'report_generator' ? 'text-emerald-400' : ''
            }`}
          >
            Report
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleNavigate('presentation_mode')}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-cyan-600 hover:bg-cyan-500 rounded-md text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Presentation className="w-3.5 h-3.5" /> Launch Jury Demo
          </button>
        </div>
      </header>

      <div className="flex-1 flex">
        {/* Left Workspace Rail (Desktop + Mobile Drawer) */}
        <aside
          className={`no-print ${
            mobileMenuOpen ? 'fixed inset-y-0 left-0 top-14 z-50 block' : 'hidden'
          } lg:block w-60 shrink-0 bg-[#0A0F1C] border-r border-slate-800 p-4 overflow-y-auto`}
        >
          <div className="space-y-5">
            {(['Core', 'Labs', 'Research'] as const).map((group) => (
              <div key={group} className="space-y-1">
                <div className="px-2.5 text-[11px] font-medium text-slate-500 mb-1.5">{group}</div>
                {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active
                            ? item.id === 'quantum_lab' || item.id === 'mass_casualty'
                              ? 'text-violet-400'
                              : 'text-cyan-400'
                            : 'text-slate-500'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            ))}

            <div className="pt-4 border-t border-slate-800 space-y-2.5 px-1">
              <button
                type="button"
                onClick={() => setOfflineTiles((v) => !v)}
                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md border text-xs cursor-pointer ${
                  offlineTiles
                    ? 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                    : 'bg-[#070B14] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <WifiOff className="w-3.5 h-3.5" /> Offline Map Mode
                </span>
                <span className="font-mono text-[10px]">{offlineTiles ? 'ON' : 'OFF'}</span>
              </button>
              <div className="text-[10px] text-slate-500 leading-relaxed px-1">
                Data source: Synthetic Raichur district research dataset · Last updated 2026-12-01 · No citizen registration required.
              </div>
            </div>
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-[1440px]">
          {activeModule === 'command_centre' && (
            <LandingView
              network={network}
              hospitals={hospitals}
              onNavigate={handleNavigate}
              offlineTiles={offlineTiles}
            />
          )}
          {activeModule === 'road_network' && (
            <RoadNetworkModule
              network={network}
              hospitals={hospitals}
              onUpdateNetwork={(next) => setNetwork(cloneNetwork(next))}
              onResetNetwork={() => setNetwork(createDefaultRaichurNetwork())}
              offlineTiles={offlineTiles}
            />
          )}
          {activeModule === 'hospitals' && (
            <HospitalCapabilityModule
              hospitals={hospitals}
              onChangeHospitals={setHospitals}
              onResetHospitals={() => setHospitals(cloneHospitals(DEFAULT_SYNTHETIC_HOSPITALS))}
            />
          )}
          {activeModule === 'individual_navigator' && (
            <IndividualNavigatorModule
              network={network}
              hospitals={hospitals}
              offlineTiles={offlineTiles}
            />
          )}
          {activeModule === 'mass_casualty' && (
            <MassCasualtyModule
              network={network}
              hospitals={hospitals}
              offlineTiles={offlineTiles}
              onScenarioResult={(scn, res) => {
                setLatestScenario(scn);
                setLatestBenchmarks(res);
              }}
            />
          )}
          {activeModule === 'quantum_lab' && (
            <QuantumLabModule network={network} hospitals={hospitals} />
          )}
          {activeModule === 'missing_data_lab' && (
            <MissingDataLabModule network={network} hospitals={hospitals} />
          )}
          {activeModule === 'monte_carlo' && (
            <MonteCarloBenchModule monteCarlo={monteCarlo} onResult={setMonteCarlo} />
          )}
          {activeModule === 'ai_assistant' && (
            <AIAssistantModule
              latestScenario={latestScenario}
              latestBenchmarks={latestBenchmarks}
              monteCarlo={monteCarlo}
            />
          )}
          {activeModule === 'report_generator' && (
            <ReportGeneratorModule
              latestScenario={latestScenario}
              latestBenchmarks={latestBenchmarks}
              monteCarlo={monteCarlo}
            />
          )}
        </main>
      </div>
    </div>
  );
}
