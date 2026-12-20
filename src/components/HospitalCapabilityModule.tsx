import React, { useMemo, useRef, useState } from 'react';
import { Download, RotateCcw, Search, Upload } from 'lucide-react';
import {
  CAPABILITY_KEYS,
  CAPABILITY_LABELS,
  cycleCapabilityState,
  hospitalsToCSV,
  parseHospitalsFromCSV,
  parseHospitalsFromJSON,
} from '../engines/HospitalCapabilityEngine';
import { triggerFileDownload } from '../engines/ResearchReportEngine';
import { CapabilityKey, CapabilityState, HospitalProfile, TraumaLevel } from '../engines/types';

interface HospitalCapabilityModuleProps {
  hospitals: HospitalProfile[];
  onChangeHospitals: (next: HospitalProfile[]) => void;
  onResetHospitals: () => void;
}

function stateButtonClass(s: CapabilityState): string {
  if (s === 'confirmed') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
  if (s === 'unavailable') return 'bg-rose-500/15 text-rose-300 border-rose-500/40';
  return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
}

function stateShort(s: CapabilityState): string {
  if (s === 'confirmed') return 'Conf';
  if (s === 'unavailable') return 'No';
  return 'Unk';
}

export const HospitalCapabilityModule: React.FC<HospitalCapabilityModuleProps> = ({
  hospitals,
  onChangeHospitals,
  onResetHospitals,
}) => {
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<'ALL' | TraumaLevel>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(hospitals[0]?.id ?? null);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    return hospitals.filter((h) => {
      if (levelFilter !== 'ALL' && h.traumaLevel !== levelFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          h.name.toLowerCase().includes(q) ||
          h.id.toLowerCase().includes(q) ||
          h.taluk.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [hospitals, search, levelFilter]);

  const selected = hospitals.find((h) => h.id === selectedId) ?? null;

  const updateCapability = (hId: string, key: CapabilityKey) => {
    onChangeHospitals(
      hospitals.map((h) =>
        h.id === hId
          ? {
              ...h,
              capabilities: { ...h.capabilities, [key]: cycleCapabilityState(h.capabilities[key]) },
            }
          : h
      )
    );
  };

  const updateField = <K extends keyof HospitalProfile>(hId: string, key: K, val: HospitalProfile[K]) => {
    onChangeHospitals(hospitals.map((h) => (h.id === hId ? { ...h, [key]: val } : h)));
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = file.name.toLowerCase().endsWith('.json')
        ? parseHospitalsFromJSON(text)
        : parseHospitalsFromCSV(text);
      onChangeHospitals(imported);
      setImportMsg(`Imported ${imported.length} hospital profile(s) from ${file.name}.`);
      setSelectedId(imported[0]?.id ?? null);
    } catch (err) {
      setImportMsg(`Import error: ${err instanceof Error ? err.message : 'Invalid file format.'}`);
    } finally {
      e.target.value = '';
    }
  };

  const summary = useMemo(() => {
    let conf = 0;
    let unk = 0;
    let unav = 0;
    for (const h of hospitals) {
      for (const k of CAPABILITY_KEYS) {
        const s = h.capabilities[k];
        if (s === 'confirmed') conf++;
        else if (s === 'unknown') unk++;
        else unav++;
      }
    }
    return { conf, unk, unav };
  }, [hospitals]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-2xl font-semibold text-white">Hospital Capability Intelligence</h2>
          <p className="text-sm text-slate-400 mt-1">
            {hospitals.length} editable synthetic profiles · Unknown resources are never equated to available ·
            Click any matrix cell to cycle Confirmed → Unknown → Unavailable.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" /> Import CSV / JSON
          </button>
          <button
            type="button"
            onClick={() => triggerFileDownload('traumaroute_hospitals.csv', hospitalsToCSV(hospitals), 'text/csv')}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() =>
              triggerFileDownload('traumaroute_hospitals.json', JSON.stringify(hospitals, null, 2), 'application/json')
            }
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Export JSON
          </button>
          <button
            type="button"
            onClick={() => {
              onResetHospitals();
              setImportMsg('Restored default 18 synthetic Raichur hospital profiles.');
            }}
            className="flex items-center gap-1.5 px-3 py-2 bg-transparent hover:bg-slate-800 border border-slate-700 rounded-md text-xs font-medium text-slate-300 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
          </button>
        </div>
      </div>

      {importMsg && (
        <div className="px-3 py-2 bg-slate-800/70 border border-slate-700 rounded-md text-xs text-slate-200">
          {importMsg}
        </div>
      )}

      {/* Filter bar + state totals */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search hospital, ID, or taluk..."
              className="pl-8 pr-3 py-1.5 bg-[#0C1220] border border-slate-700 rounded-md text-xs text-slate-200 w-60"
            />
          </div>
          {(['ALL', 'Level-I', 'Level-II', 'Level-III', 'CHC', 'PHC'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setLevelFilter(lvl)}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer whitespace-nowrap ${
                levelFilter === lvl
                  ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300'
                  : 'bg-[#0C1220] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {lvl === 'ALL' ? 'All Levels' : lvl}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-400">
          <span className="text-emerald-400">{summary.conf} Confirmed</span>
          <span aria-hidden="true">·</span>
          <span className="text-amber-400">{summary.unk} Unknown</span>
          <span aria-hidden="true">·</span>
          <span className="text-rose-400">{summary.unav} Unavailable</span>
        </div>
      </div>

      {/* Capability Matrix */}
      <div className="overflow-x-auto bg-[#0C1220] border border-slate-800 rounded-lg">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800">
              <th className="text-left p-3 font-medium">Facility (Synthetic)</th>
              <th className="text-left p-2 font-medium">Level</th>
              <th className="text-center p-2 font-medium">Ready</th>
              {CAPABILITY_KEYS.map((k) => (
                <th key={k} className="text-center p-2 font-medium whitespace-nowrap">
                  {CAPABILITY_LABELS[k].replace('Operating Theatre', 'OT').replace('Emergency Dept', 'ED').replace('Stabilisation', 'Stab')}
                </th>
              ))}
              <th className="text-right p-2 font-medium">Cap</th>
              <th className="text-right p-3 font-medium">Rel.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {filtered.map((h) => (
              <tr
                key={h.id}
                onClick={() => setSelectedId(h.id)}
                className={`cursor-pointer transition-colors ${
                  selectedId === h.id ? 'bg-cyan-500/5' : 'hover:bg-slate-800/30'
                }`}
              >
                <td className="p-3">
                  <div className="font-medium text-slate-200">{h.shortName}</div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {h.id} · {h.taluk}
                  </div>
                </td>
                <td className="p-2 text-slate-300 whitespace-nowrap">{h.traumaLevel}</td>
                <td className="p-2 text-center">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateField(h.id, 'readinessState', cycleCapabilityState(h.readinessState));
                    }}
                    className={`px-2 py-0.5 rounded border text-[11px] font-medium cursor-pointer ${stateButtonClass(h.readinessState)}`}
                  >
                    {stateShort(h.readinessState)}
                  </button>
                </td>
                {CAPABILITY_KEYS.map((k) => (
                  <td key={k} className="p-2 text-center">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateCapability(h.id, k);
                      }}
                      className={`w-11 py-0.5 rounded border text-[11px] font-medium cursor-pointer ${stateButtonClass(h.capabilities[k])}`}
                    >
                      {stateShort(h.capabilities[k])}
                    </button>
                  </td>
                ))}
                <td className="p-2 text-right font-mono tabular-nums text-slate-200">{h.simulatedCapacity}</td>
                <td className="p-3 text-right font-mono tabular-nums text-slate-300">
                  {Math.round(h.dataReliability * 100)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Editor Drawer for Selected Hospital */}
      {selected && (
        <div className="p-5 bg-[#0C1220] border border-slate-800 rounded-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-white">
                Edit Parameters: {selected.name}
              </h3>
              <p className="text-xs text-slate-400 font-mono">
                {selected.id} · {selected.lat.toFixed(4)}°N, {selected.lng.toFixed(4)}°E · Last verified: {selected.lastVerified} · Synthetic
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Simulated Capacity (slots)</label>
              <input
                type="number"
                min={0}
                max={30}
                value={selected.simulatedCapacity}
                onChange={(e) => updateField(selected.id, 'simulatedCapacity', Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-1.5 bg-[#070B14] border border-slate-700 rounded-md text-xs font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Preparation Delay (min)</label>
              <input
                type="number"
                min={0}
                max={120}
                value={selected.prepDelayMin}
                onChange={(e) => updateField(selected.id, 'prepDelayMin', Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-1.5 bg-[#070B14] border border-slate-700 rounded-md text-xs font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Referral Delay (min)</label>
              <input
                type="number"
                min={0}
                max={180}
                value={selected.referralDelayMin}
                onChange={(e) => updateField(selected.id, 'referralDelayMin', Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-1.5 bg-[#070B14] border border-slate-700 rounded-md text-xs font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Data Reliability ({Math.round(selected.dataReliability * 100)}%)
              </label>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.02}
                value={selected.dataReliability}
                onChange={(e) => updateField(selected.id, 'dataReliability', Number(e.target.value))}
                className="w-full mt-2"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Last Verified Date</label>
              <input
                type="date"
                value={selected.lastVerified}
                onChange={(e) => updateField(selected.id, 'lastVerified', e.target.value)}
                className="w-full px-3 py-1.5 bg-[#070B14] border border-slate-700 rounded-md text-xs font-mono text-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
