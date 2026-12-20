import React, { useMemo, useState } from 'react';
import { Download, RefreshCw, Route, TriangleAlert, Waves, XCircle } from 'lucide-react';
import { computeAlternativeRoutes, runShortestPath, tryOsrmRoute } from '../engines/ClassicalRoutingEngine';
import { exportNetworkToGeoJSON } from '../engines/RoadNetworkEngine';
import { triggerFileDownload } from '../engines/ResearchReportEngine';
import { HospitalProfile, RoadEdge, RoadNetwork, RouteResult } from '../engines/types';
import { MapRouteOverlay, RaichurMap } from './RaichurMap';

interface RoadNetworkModuleProps {
  network: RoadNetwork;
  hospitals: HospitalProfile[];
  onUpdateNetwork: (next: RoadNetwork) => void;
  onResetNetwork: () => void;
  offlineTiles: boolean;
}

export const RoadNetworkModule: React.FC<RoadNetworkModuleProps> = ({
  network,
  hospitals,
  onUpdateNetwork,
  onResetNetwork,
  offlineTiles,
}) => {
  const [fromId, setFromId] = useState('kowtal');
  const [toId, setToId] = useState('raichur_city');
  const [speedMult, setSpeedMult] = useState(1.0);
  const [osrmStatus, setOsrmStatus] = useState<'idle' | 'loading' | 'ok' | 'fallback'>('idle');
  const [osrmRoute, setOsrmRoute] = useState<RouteResult | null>(null);
  const [clickTarget, setClickTarget] = useState<'from' | 'to'>('from');

  const dijkstra = useMemo(
    () => runShortestPath(network, fromId, toId, 'dijkstra'),
    [network, fromId, toId]
  );
  const astar = useMemo(
    () => runShortestPath(network, fromId, toId, 'astar'),
    [network, fromId, toId]
  );
  const alternatives = useMemo(
    () => computeAlternativeRoutes(network, fromId, toId, 3),
    [network, fromId, toId]
  );

  const toggleEdgeStatus = (edgeId: string, mode: 'closed' | 'flooded') => {
    const next: RoadNetwork = {
      ...network,
      edges: network.edges.map((e) => {
        if (e.id !== edgeId) return e;
        if (mode === 'closed') return { ...e, isClosed: !e.isClosed };
        return { ...e, isFlooded: !e.isFlooded };
      }),
    };
    onUpdateNetwork(next);
  };

  const applyFloodPreset = () => {
    onUpdateNetwork({
      ...network,
      edges: network.edges.map((e) =>
        e.seasonalRisk === 'flood_prone' ? { ...e, isFlooded: true, isClosed: e.roadClass === 'rural_road' } : e
      ),
    });
  };

  const applySpeedMultiplier = (val: number) => {
    setSpeedMult(val);
    onUpdateNetwork({
      ...network,
      edges: network.edges.map((e) => ({ ...e, speedMultiplier: val })),
    });
  };

  const handleEdgeClick = (edge: RoadEdge) => {
    // Cycle: open -> flooded -> closed -> open
    const next: RoadNetwork = {
      ...network,
      edges: network.edges.map((e) => {
        if (e.id !== edge.id) return e;
        if (!e.isFlooded && !e.isClosed) return { ...e, isFlooded: true };
        if (e.isFlooded && !e.isClosed) return { ...e, isClosed: true, isFlooded: false };
        return { ...e, isClosed: false, isFlooded: false };
      }),
    };
    onUpdateNetwork(next);
  };

  const probeOsrm = async () => {
    const fromNode = network.nodes.find((n) => n.id === fromId);
    const toNode = network.nodes.find((n) => n.id === toId);
    if (!fromNode || !toNode) return;
    setOsrmStatus('loading');
    const res = await tryOsrmRoute(fromNode, toNode);
    if (res) {
      setOsrmRoute(res);
      setOsrmStatus('ok');
    } else {
      setOsrmRoute(null);
      setOsrmStatus('fallback');
    }
  };

  const routeOverlays: MapRouteOverlay[] = [];
  if (alternatives[2]?.found) {
    routeOverlays.push({
      id: 'alt2',
      label: `Alt 2: ${alternatives[2].travelTimeMin} min (${alternatives[2].distanceKm} km)`,
      coordinates: alternatives[2].coordinates,
      color: '#64748B',
      dashed: true,
      weight: 2.5,
    });
  }
  if (alternatives[1]?.found) {
    routeOverlays.push({
      id: 'alt1',
      label: `Alt 1: ${alternatives[1].travelTimeMin} min (${alternatives[1].distanceKm} km)`,
      coordinates: alternatives[1].coordinates,
      color: '#8B5CF6',
      dashed: true,
      weight: 3,
    });
  }
  if (astar.found) {
    routeOverlays.push({
      id: 'astar',
      label: `A* Shortest: ${astar.travelTimeMin} min (${astar.distanceKm} km)`,
      coordinates: astar.coordinates,
      color: '#06B6D4',
      weight: 4.5,
      animate: true,
    });
  }
  if (osrmRoute?.found) {
    routeOverlays.push({
      id: 'osrm',
      label: `OSRM Live: ${osrmRoute.travelTimeMin} min (${osrmRoute.distanceKm} km)`,
      coordinates: osrmRoute.coordinates,
      color: '#10B981',
      dashed: true,
      weight: 3,
    });
  }

  const closedCount = network.edges.filter((e) => e.isClosed).length;
  const floodedCount = network.edges.filter((e) => e.isFlooded).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-2xl font-semibold text-white">Geospatial Road Network Intelligence</h2>
          <p className="text-sm text-slate-400 mt-1">
            Raichur district graph ({network.nodes.length} nodes, {network.edges.length} edges) ·
            Classical shortest-path routing via Dijkstra &amp; A* · Click any road segment to cycle Open → Flooded → Closed.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={applyFloodPreset}
            className="flex items-center gap-1.5 px-3 py-2 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 rounded-md text-xs font-medium text-amber-300 cursor-pointer whitespace-nowrap"
          >
            <Waves className="w-3.5 h-3.5" /> Simulate Monsoon Floods
          </button>
          <button
            type="button"
            onClick={() => triggerFileDownload('raichur_network.geojson', exportNetworkToGeoJSON(network), 'application/geo+json')}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Export GeoJSON
          </button>
          <button
            type="button"
            onClick={() => {
              setSpeedMult(1.0);
              setOsrmRoute(null);
              setOsrmStatus('idle');
              onResetNetwork();
            }}
            className="flex items-center gap-1.5 px-3 py-2 bg-transparent hover:bg-slate-800 border border-slate-700 rounded-md text-xs font-medium text-slate-300 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Reset Roads
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Controls Column */}
        <div className="lg:col-span-4 space-y-5">
          <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg space-y-4">
            <h3 className="text-sm font-semibold text-white">Route Probe (Classical Graph)</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Origin Node</label>
                <select
                  value={fromId}
                  onChange={(e) => setFromId(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#070B14] border border-slate-700 rounded-md text-xs text-slate-200"
                >
                  {network.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Destination Node</label>
                <select
                  value={toId}
                  onChange={(e) => setToId(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#070B14] border border-slate-700 rounded-md text-xs text-slate-200"
                >
                  {network.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>Map click sets:</span>
              <button
                type="button"
                onClick={() => setClickTarget('from')}
                className={`px-2 py-1 rounded border cursor-pointer ${
                  clickTarget === 'from' ? 'border-cyan-500 text-cyan-300 bg-cyan-500/10' : 'border-slate-700 text-slate-400'
                }`}
              >
                Origin
              </button>
              <button
                type="button"
                onClick={() => setClickTarget('to')}
                className={`px-2 py-1 rounded border cursor-pointer ${
                  clickTarget === 'to' ? 'border-cyan-500 text-cyan-300 bg-cyan-500/10' : 'border-slate-700 text-slate-400'
                }`}
              >
                Destination
              </button>
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Network Speed Multiplier</span>
                <span className="font-mono text-slate-200 tabular-nums">{speedMult.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={1.2}
                step={0.05}
                value={speedMult}
                onChange={(e) => applySpeedMultiplier(Number(e.target.value))}
                className="w-full"
              />
            </div>

            <button
              type="button"
              onClick={probeOsrm}
              disabled={osrmStatus === 'loading'}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 rounded-md text-xs font-medium text-cyan-200 cursor-pointer disabled:opacity-50"
            >
              <Route className="w-3.5 h-3.5" />
              {osrmStatus === 'loading' ? 'Querying OSRM...' : 'Try Optional OSRM Live Route'}
            </button>
            {osrmStatus === 'ok' && osrmRoute && (
              <p className="text-xs text-emerald-400">
                OSRM reachable: {osrmRoute.distanceKm} km · {osrmRoute.travelTimeMin} min (drawn in dashed green).
              </p>
            )}
            {osrmStatus === 'fallback' && (
              <p className="text-xs text-amber-400">
                OSRM unreachable or blocked in current environment. Continuing offline using synthetic Raichur graph.
              </p>
            )}
          </div>

          {/* Dijkstra vs A* comparison */}
          <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg space-y-3">
            <h3 className="text-sm font-semibold text-white">Algorithm Comparison</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="text-left pb-2 font-medium">Metric</th>
                  <th className="text-right pb-2 font-medium">Dijkstra</th>
                  <th className="text-right pb-2 font-medium">A* Search</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums text-slate-200">
                <tr className="border-b border-slate-800/60">
                  <td className="py-1.5 font-sans text-slate-400">Travel time</td>
                  <td className="text-right">{dijkstra.found ? `${dijkstra.travelTimeMin} min` : 'Blocked'}</td>
                  <td className="text-right text-cyan-300">{astar.found ? `${astar.travelTimeMin} min` : 'Blocked'}</td>
                </tr>
                <tr className="border-b border-slate-800/60">
                  <td className="py-1.5 font-sans text-slate-400">Distance</td>
                  <td className="text-right">{dijkstra.found ? `${dijkstra.distanceKm} km` : '—'}</td>
                  <td className="text-right">{astar.found ? `${astar.distanceKm} km` : '—'}</td>
                </tr>
                <tr className="border-b border-slate-800/60">
                  <td className="py-1.5 font-sans text-slate-400">Nodes visited</td>
                  <td className="text-right">{dijkstra.visitedCount}</td>
                  <td className="text-right text-emerald-400">{astar.visitedCount}</td>
                </tr>
                <tr>
                  <td className="py-1.5 font-sans text-slate-400">Compute time</td>
                  <td className="text-right">{dijkstra.computeTimeMs} ms</td>
                  <td className="text-right">{astar.computeTimeMs} ms</td>
                </tr>
              </tbody>
            </table>
            {!astar.found && (
              <div className="flex items-center gap-2 text-xs text-rose-400">
                <TriangleAlert className="w-4 h-4 shrink-0" /> Route disconnected due to simulated closures.
              </div>
            )}
            <div className="text-[11px] text-slate-400 pt-1">
              Active disruptions: {closedCount} closed · {floodedCount} flooded · {alternatives.length} distinct path(s) found.
            </div>
          </div>
        </div>

        {/* Map Column */}
        <div className="lg:col-span-8 space-y-4">
          <RaichurMap
            network={network}
            hospitals={hospitals}
            routes={routeOverlays}
            selectedNodeId={fromId}
            onNodeClick={(id) => (clickTarget === 'from' ? setFromId(id) : setToId(id))}
            onEdgeClick={handleEdgeClick}
            heightClass="h-[480px]"
            forceOffline={offlineTiles}
          />

          {/* Road Segment Status Table */}
          <div className="p-4 bg-[#0C1220] border border-slate-800 rounded-lg">
            <h3 className="text-sm font-semibold text-white mb-3">Flood-Prone &amp; Major Corridors</h3>
            <div className="overflow-x-auto max-h-56 overflow-y-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="text-left pb-2 font-medium">Segment</th>
                    <th className="text-left pb-2 font-medium">Class</th>
                    <th className="text-right pb-2 font-medium">Dist.</th>
                    <th className="text-left pb-2 pl-4 font-medium">Risk</th>
                    <th className="text-right pb-2 font-medium">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {network.edges.slice(0, 24).map((edge) => (
                    <tr key={edge.id} className="hover:bg-slate-800/30">
                      <td className="py-1.5 text-slate-200">{edge.label}</td>
                      <td className="py-1.5 text-slate-400 capitalize">{edge.roadClass.replace('_', ' ')}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums text-slate-300">{edge.distanceKm} km</td>
                      <td className="py-1.5 pl-4 text-slate-400 capitalize">{edge.seasonalRisk.replace('_', ' ')}</td>
                      <td className="py-1.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleEdgeStatus(edge.id, 'flooded')}
                          className={`mr-1.5 px-2 py-0.5 rounded border text-[11px] cursor-pointer ${
                            edge.isFlooded
                              ? 'border-amber-500 text-amber-300 bg-amber-500/15'
                              : 'border-slate-700 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {edge.isFlooded ? 'Flooded' : 'Flood'}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleEdgeStatus(edge.id, 'closed')}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] cursor-pointer ${
                            edge.isClosed
                              ? 'border-rose-500 text-rose-300 bg-rose-500/15'
                              : 'border-slate-700 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {edge.isClosed && <XCircle className="w-3 h-3" />}
                          {edge.isClosed ? 'Closed' : 'Close'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
