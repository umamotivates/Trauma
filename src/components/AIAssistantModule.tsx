import React, { useEffect, useState } from 'react';
import { Send, ShieldCheck } from 'lucide-react';
import { generateRuleBasedExplanation } from '../engines/RuleBasedExplanationEngine';
import { AllocationBenchmarkResult, MonteCarloResult, ScenarioData } from '../engines/types';

interface AIAssistantModuleProps {
  latestScenario: ScenarioData | null;
  latestBenchmarks: AllocationBenchmarkResult[];
  monteCarlo: MonteCarloResult | null;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  sourceLabel?: string;
  text: string;
}

const SUGGESTED_QUESTIONS = [
  'Interpret the latest benchmark table honestly — where does Classical Min-Cost Flow match or beat QUBO-SA?',
  'Explain how binary slack variables prevent penalising unused hospital capacity in our QUBO formulation.',
  'Why should "unknown" hospital capability never be equated to "available" in rural emergency routing?',
  'What are the key computational and clinical limitations we should present to the IIT Madras hackathon jury?',
];

export const AIAssistantModule: React.FC<AIAssistantModuleProps> = ({
  latestScenario,
  latestBenchmarks,
  monteCarlo,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [serverReady, setServerReady] = useState<boolean | null>(null);
  const [engineMode, setEngineMode] = useState<'auto' | 'local_only'>('auto');

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setServerReady(Boolean(d.geminiConfigured)))
      .catch(() => setServerReady(false));
  }, []);

  const buildStructuredContext = () => ({
    scenario: latestScenario
      ? {
          name: latestScenario.name,
          seed: latestScenario.seed,
          victims: latestScenario.patients.length,
          hospitals: latestScenario.observedHospitals.length,
          ambulances: latestScenario.ambulances.length,
          missingData: latestScenario.missingData,
          disruptedRoadSegments: latestScenario.disruptedEdgeIds.length,
        }
      : null,
    singleRunBenchmarks: latestBenchmarks.map((b) => ({
      algorithm: b.algorithmName,
      meanAccessMin: b.meanTreatmentAccessMin,
      meanPenalisedAccessMin: b.meanPenalisedAccessMin,
      maxWaitMin: b.maxWaitTimeMin,
      secondaryTransferRatePct: b.secondaryTransferRate,
      unsuitableTruthRatePct: b.unsuitableTruthRate,
      unresolvedCount: b.unresolvedCount,
      unresolvedRatePct: b.unresolvedRate,
      capacityViolations: b.feasibility.capacityViolations,
      isFeasible: b.feasibility.isFeasible,
      runtimeMs: b.runtimeMs,
      optimalityGapPct: b.optimalityGapPct,
    })),
    monteCarlo: monteCarlo
      ? {
          runs: monteCarlo.completedRuns,
          seed: monteCarlo.config.seed,
          missingDataPct: monteCarlo.config.missingDataPct,
          pattern: monteCarlo.config.pattern,
          stats: monteCarlo.stats.map((s) => ({
            algorithm: s.algorithmName,
            penalisedMean: s.penalisedAccessTime.mean,
            stdDev: s.penalisedAccessTime.stdDev,
            ci95: [s.penalisedAccessTime.ci95Low, s.penalisedAccessTime.ci95High],
            median: s.penalisedAccessTime.median,
            iqr: s.penalisedAccessTime.iqr,
            p95: s.penalisedAccessTime.p95,
            secondaryTransferRatePct: s.secondaryTransferRate.mean,
            unresolvedRatePct: s.unresolvedRate.mean,
            capacityViolationFreqPct: s.capacityViolationFreq,
            quboWinsVsThis: s.quboWinsVsThis,
            thisWinsVsQubo: s.thisWinsVsQubo,
            tiesVsQubo: s.tiesVsQubo,
          })),
        }
      : null,
  });

  const runLocalFallback = (question: string, prefixNote?: string) => {
    const local = generateRuleBasedExplanation(question, {
      scenario: latestScenario,
      benchmarks: latestBenchmarks,
      monteCarlo,
    });
    setMessages((prev) => [
      ...prev,
      {
        role: 'assistant',
        sourceLabel: prefixNote
          ? `Deterministic Local Engine (${prefixNote})`
          : 'Deterministic Local Engine (Offline · No API Key Required)',
        text: local.answer,
      },
    ]);
  };

  const askQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');

    // If user selected offline mode or Gemini is known unconfigured, answer deterministically immediately
    if (engineMode === 'local_only' || serverReady === false) {
      runLocalFallback(trimmed, engineMode === 'local_only' ? 'Local Mode Selected' : 'Gemini Not Configured');
      return;
    }

    setLoading(true);
    try {
      const resp = await fetch('/api/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed, context: buildStructuredContext() }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.answer) {
        // Automatic seamless fallback to deterministic rule-based engine
        runLocalFallback(trimmed, 'Gemini Unavailable — Auto Fallback');
      } else {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', sourceLabel: 'Gemini Research Assistant (Optional Server Enhancement)', text: data.answer },
        ]);
      }
    } catch {
      runLocalFallback(trimmed, 'Offline — Auto Fallback');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono text-cyan-400 mb-1">OPTIONAL INTERPRETATION LAYER · OFFLINE FALLBACK READY</div>
          <h2 className="text-2xl font-semibold text-white">Explainable AI Research Assistant</h2>
          <p className="text-sm text-slate-400 mt-1">
            Uses server-side Gemini when configured, and automatically switches to a deterministic local rule-based
            explanation engine whenever offline or without an API key.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#0C1220] border border-slate-800 rounded-md text-xs">
          <button
            type="button"
            onClick={() => setEngineMode('auto')}
            className={`px-3 py-1.5 rounded cursor-pointer whitespace-nowrap ${
              engineMode === 'auto' ? 'bg-cyan-600/25 text-cyan-200 border border-cyan-500/40' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Auto (Gemini + Local)
          </button>
          <button
            type="button"
            onClick={() => setEngineMode('local_only')}
            className={`px-3 py-1.5 rounded cursor-pointer whitespace-nowrap ${
              engineMode === 'local_only' ? 'bg-emerald-600/20 text-emerald-200 border border-emerald-500/40' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Local Only (No API)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-4">
          <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg space-y-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-white">
              <ShieldCheck className="w-4 h-4 text-emerald-400" /> Active Explanation Engine
            </div>
            <div className="space-y-1.5 text-slate-400">
              <div>
                Optional Gemini:{' '}
                <span className={serverReady ? 'text-emerald-400' : 'text-amber-400'}>
                  {serverReady === null ? 'Checking...' : serverReady ? 'Available (server-side)' : 'Unavailable (using local engine)'}
                </span>
              </div>
              <div>
                Fallback engine: <span className="text-emerald-400">Rule-Based TypeScript (Always Ready)</span>
              </div>
              <div>
                Single scenario:{' '}
                <span className="text-slate-200">
                  {latestScenario ? `${latestScenario.name} (${latestBenchmarks.length} algos)` : 'None saved yet'}
                </span>
              </div>
              <div>
                Monte Carlo batch:{' '}
                <span className="text-slate-200">
                  {monteCarlo ? `${monteCarlo.completedRuns} runs (seed ${monteCarlo.config.seed})` : 'None executed yet'}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-800">
              Zero API key prompts or blocking screens. All computational engines run locally regardless of Gemini availability.
            </p>
          </div>

          <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg space-y-2">
            <div className="text-xs font-semibold text-white mb-2">Quick Research Prompts</div>
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => askQuestion(q)}
                className="w-full text-left p-2.5 bg-[#070B14] hover:bg-slate-800 border border-slate-800 rounded text-xs text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 flex flex-col bg-[#0C1220] border border-slate-800 rounded-lg overflow-hidden h-[520px]">
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 && (
              <div className="h-full flex items-center justify-center text-center text-xs text-slate-400 px-6">
                Ask about QUBO constraints, slack variables, uncertainty exposure, or your latest computed benchmark results.
                Works seamlessly online or completely offline.
              </div>
            )}
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3.5 rounded-lg text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-cyan-500/15 border border-cyan-500/30 text-slate-100 ml-8'
                    : 'bg-[#070B14] border border-slate-800 text-slate-200 mr-8'
                }`}
              >
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                  {m.role === 'user' ? 'Researcher' : m.sourceLabel ?? 'Research Assistant'}
                </div>
                {m.text}
              </div>
            ))}
            {loading && (
              <div className="p-3 bg-[#070B14] border border-slate-800 rounded-lg text-xs text-slate-400 mr-8">
                Analysing attached computational context...
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              askQuestion(input);
            }}
            className="p-3 border-t border-slate-800 flex items-center gap-2 bg-[#070B14]"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about algorithms, computed metrics, or experimental limitations..."
              className="flex-1 px-3 py-2 bg-[#0C1220] border border-slate-700 rounded-md text-xs text-slate-200"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="flex items-center gap-1.5 px-4 py-2 bg-cyan-600 hover:bg-cyan-500 rounded-md text-xs font-medium text-white cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" /> Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
