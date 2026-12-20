import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { HospitalProfile, IncidentCluster, RoadEdge, RoadNetwork } from '../engines/types';
import { WifiOff, Globe } from 'lucide-react';

export interface MapRouteOverlay {
  id: string;
  label: string;
  coordinates: [number, number][];
  color: string;
  dashed?: boolean;
  weight?: number;
  animate?: boolean;
}

export interface MapAmbulanceOverlay {
  id: string;
  label: string;
  from: [number, number];
  to: [number, number];
  color: string;
}

interface RaichurMapProps {
  network: RoadNetwork;
  hospitals?: HospitalProfile[];
  incidents?: IncidentCluster[];
  routes?: MapRouteOverlay[];
  ambulances?: MapAmbulanceOverlay[];
  selectedNodeId?: string;
  onNodeClick?: (nodeId: string) => void;
  onEdgeClick?: (edge: RoadEdge) => void;
  onHospitalClick?: (hospital: HospitalProfile) => void;
  heightClass?: string;
  showOfflineToggle?: boolean;
  forceOffline?: boolean;
  animateAmbulances?: boolean;
}

const RAICHUR_CENTER: [number, number] = [16.08, 76.96];

function readinessColor(state: HospitalProfile['readinessState']): string {
  if (state === 'confirmed') return '#10B981';
  if (state === 'unavailable') return '#EF4444';
  return '#F59E0B';
}

export const RaichurMap: React.FC<RaichurMapProps> = ({
  network,
  hospitals = [],
  incidents = [],
  routes = [],
  ambulances = [],
  selectedNodeId,
  onNodeClick,
  onEdgeClick,
  onHospitalClick,
  heightClass = 'h-[460px]',
  showOfflineToggle = true,
  forceOffline = false,
  animateAmbulances = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const [offlineMode, setOfflineMode] = useState(forceOffline);
  const [tileError, setTileError] = useState(false);
  const [animProgress, setAnimProgress] = useState(0);

  useEffect(() => {
    setOfflineMode(forceOffline);
  }, [forceOffline]);

  // Smooth simulated ambulance marker progress
  useEffect(() => {
    if (!animateAmbulances || ambulances.length === 0) return;
    let frame = 0;
    const id = window.setInterval(() => {
      frame = (frame + 2) % 100;
      setAnimProgress(frame / 100);
    }, 90);
    return () => window.clearInterval(id);
  }, [animateAmbulances, ambulances.length]);

  const useVectorFallback = offlineMode || tileError;

  // Initialize Leaflet map
  useEffect(() => {
    if (useVectorFallback || !containerRef.current) return;
    if (mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: RAICHUR_CENTER,
      zoom: 9,
      zoomControl: true,
      preferCanvas: true,
    });

    const tileLayer = L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      {
        attribution: '&copy; OpenStreetMap contributors &copy; CARTO · Synthetic overlay',
        maxZoom: 18,
      }
    );

    let errCount = 0;
    tileLayer.on('tileerror', () => {
      errCount++;
      if (errCount >= 4) {
        setTileError(true);
      }
    });
    tileLayer.addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [useVectorFallback]);

  // Render overlays on Leaflet
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group || useVectorFallback) return;
    group.clearLayers();

    const nodeMap = new Map(network.nodes.map((n) => [n.id, n]));

    // 1. Road network edges
    for (const edge of network.edges) {
      const a = nodeMap.get(edge.from);
      const b = nodeMap.get(edge.to);
      if (!a || !b) continue;
      const color = edge.isClosed
        ? '#EF4444'
        : edge.isFlooded
        ? '#F59E0B'
        : edge.roadClass === 'national_highway'
        ? '#38BDF8'
        : edge.roadClass === 'state_highway'
        ? '#334155'
        : '#1E293B';
      const line = L.polyline(
        [
          [a.lat, a.lng],
          [b.lat, b.lng],
        ],
        {
          color,
          weight: edge.isClosed ? 3 : edge.roadClass === 'national_highway' ? 2.5 : 1.5,
          opacity: edge.isClosed ? 0.9 : edge.isFlooded ? 0.85 : 0.72,
          dashArray: edge.isClosed ? '5,6' : edge.isFlooded ? '3,5' : undefined,
        }
      );
      line.bindTooltip(
        `${edge.label} · ${edge.distanceKm} km · ${edge.isClosed ? 'CLOSED' : edge.isFlooded ? 'FLOODED' : `${Math.round(edge.baseSpeedKmh * edge.speedMultiplier)} km/h`}`,
        { sticky: true }
      );
      if (onEdgeClick) {
        line.on('click', () => onEdgeClick(edge));
      }
      line.addTo(group);
    }

    // 2. Highlighted routes
    for (const r of routes) {
      if (r.coordinates.length < 2) continue;
      const poly = L.polyline(r.coordinates, {
        color: r.color,
        weight: r.weight ?? 4,
        opacity: 0.95,
        dashArray: r.dashed ? '8,8' : undefined,
      });
      poly.bindTooltip(r.label, { sticky: true });
      poly.addTo(group);
    }

    // 3. Graph nodes
    for (const node of network.nodes) {
      const isSelected = node.id === selectedNodeId;
      const m = L.circleMarker([node.lat, node.lng], {
        radius: isSelected ? 7 : node.type === 'town' ? 4 : 3,
        color: isSelected ? '#38BDF8' : '#64748B',
        fillColor: isSelected ? '#06B6D4' : '#0F172A',
        fillOpacity: 0.95,
        weight: isSelected ? 2 : 1,
      });
      m.bindTooltip(`${node.name} (${node.taluk})`, { direction: 'top' });
      if (onNodeClick) {
        m.on('click', () => onNodeClick(node.id));
      }
      m.addTo(group);
    }

    // 4. Hospitals
    for (const h of hospitals) {
      const col = readinessColor(h.readinessState);
      const marker = L.circleMarker([h.lat, h.lng], {
        radius: h.traumaLevel === 'Level-I' ? 8 : h.traumaLevel === 'Level-II' ? 6.5 : 5,
        color: '#070B14',
        fillColor: col,
        fillOpacity: 0.95,
        weight: 2,
      });
      marker.bindTooltip(
        `<b>${h.shortName}</b> (${h.traumaLevel})<br/>Readiness: ${h.readinessState.toUpperCase()} · Cap: ${h.simulatedCapacity} · <i>Synthetic</i>`,
        { direction: 'top' }
      );
      if (onHospitalClick) {
        marker.on('click', () => onHospitalClick(h));
      }
      marker.addTo(group);
    }

    // 5. Incident clusters
    for (const inc of incidents) {
      const m = L.circleMarker([inc.lat, inc.lng], {
        radius: Math.min(16, 7 + inc.victimCount * 0.35),
        color: '#EF4444',
        fillColor: '#EF4444',
        fillOpacity: 0.35,
        weight: 2,
      });
      m.bindTooltip(`<b>${inc.label}</b><br/>${inc.victimCount} simulated victim(s)`, { direction: 'top' });
      m.addTo(group);
    }

    // 6. Simulated ambulance markers
    if (animateAmbulances) {
      for (const amb of ambulances) {
        const lat = amb.from[0] + (amb.to[0] - amb.from[0]) * animProgress;
        const lng = amb.from[1] + (amb.to[1] - amb.from[1]) * animProgress;
        const m = L.circleMarker([lat, lng], {
          radius: 4,
          color: '#FFFFFF',
          fillColor: amb.color,
          fillOpacity: 1,
          weight: 1.5,
        });
        m.bindTooltip(`${amb.label} (Simulated movement)`);
        m.addTo(group);
      }
    }
  }, [
    network,
    hospitals,
    incidents,
    routes,
    ambulances,
    selectedNodeId,
    onNodeClick,
    onEdgeClick,
    onHospitalClick,
    useVectorFallback,
    animateAmbulances,
    animProgress,
  ]);

  // SVG vector fallback projection bounds
  const svgBounds = useMemo(() => {
    const lats = network.nodes.map((n) => n.lat);
    const lngs = network.nodes.map((n) => n.lng);
    const minLat = Math.min(...lats) - 0.08;
    const maxLat = Math.max(...lats) + 0.08;
    const minLng = Math.min(...lngs) - 0.08;
    const maxLng = Math.max(...lngs) + 0.08;
    const project = (lat: number, lng: number): [number, number] => {
      const x = ((lng - minLng) / (maxLng - minLng)) * 900;
      const y = ((maxLat - lat) / (maxLat - minLat)) * 520;
      return [x, y];
    };
    return { project };
  }, [network.nodes]);

  const nodeMap = useMemo(() => new Map(network.nodes.map((n) => [n.id, n])), [network.nodes]);

  return (
    <div className={`relative w-full ${heightClass} bg-[#09101F] border border-slate-800 rounded-lg overflow-hidden`}>
      {!useVectorFallback ? (
        <div ref={containerRef} className="w-full h-full z-0" />
      ) : (
        <svg viewBox="0 0 900 520" className="w-full h-full bg-[#09101F]" role="img" aria-label="Raichur District Offline Vector Road Network">
          <defs>
            <pattern id="gridRaichur" width="45" height="45" patternUnits="userSpaceOnUse">
              <path d="M 45 0 L 0 0 0 45" fill="none" stroke="#1E293B" strokeWidth="0.6" />
            </pattern>
          </defs>
          <rect width="900" height="520" fill="url(#gridRaichur)" />

          {network.edges.map((edge) => {
            const a = nodeMap.get(edge.from);
            const b = nodeMap.get(edge.to);
            if (!a || !b) return null;
            const [x1, y1] = svgBounds.project(a.lat, a.lng);
            const [x2, y2] = svgBounds.project(b.lat, b.lng);
            const stroke = edge.isClosed
              ? '#EF4444'
              : edge.isFlooded
              ? '#F59E0B'
              : edge.roadClass === 'national_highway'
              ? '#38BDF8'
              : '#334155';
            return (
              <line
                key={edge.id}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={stroke}
                strokeWidth={edge.isClosed ? 3 : edge.roadClass === 'national_highway' ? 2.5 : 1.4}
                strokeDasharray={edge.isClosed ? '6 6' : edge.isFlooded ? '3 5' : undefined}
                className={onEdgeClick ? 'cursor-pointer hover:opacity-100 opacity-80' : 'opacity-80'}
                onClick={() => onEdgeClick?.(edge)}
              >
                <title>{`${edge.label} · ${edge.distanceKm} km · ${edge.isClosed ? 'CLOSED' : edge.isFlooded ? 'FLOODED' : 'Open'}`}</title>
              </line>
            );
          })}

          {routes.map((r) => {
            if (r.coordinates.length < 2) return null;
            const pts = r.coordinates
              .map(([lat, lng]) => svgBounds.project(lat, lng).join(','))
              .join(' ');
            return (
              <polyline
                key={r.id}
                points={pts}
                fill="none"
                stroke={r.color}
                strokeWidth={r.weight ?? 3.5}
                strokeDasharray={r.dashed || r.animate ? '8 6' : undefined}
                className={r.animate ? 'animate-route-dash' : ''}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <title>{r.label}</title>
              </polyline>
            );
          })}

          {network.nodes.map((node) => {
            const [x, y] = svgBounds.project(node.lat, node.lng);
            const isSel = node.id === selectedNodeId;
            return (
              <g
                key={node.id}
                className={onNodeClick ? 'cursor-pointer' : ''}
                onClick={() => onNodeClick?.(node.id)}
              >
                <circle
                  cx={x}
                  cy={y}
                  r={isSel ? 7 : node.type === 'town' ? 4 : 3}
                  fill={isSel ? '#06B6D4' : '#0F172A'}
                  stroke={isSel ? '#38BDF8' : '#64748B'}
                  strokeWidth={isSel ? 2 : 1}
                />
                {(node.type === 'town' || isSel) && (
                  <text x={x + 8} y={y + 3} fontSize="10" fill="#94A3B8" fontFamily="DM Sans, sans-serif">
                    {node.name.replace(' Town', '').replace(' Hub', '')}
                  </text>
                )}
              </g>
            );
          })}

          {hospitals.map((h) => {
            const [x, y] = svgBounds.project(h.lat, h.lng);
            return (
              <circle
                key={h.id}
                cx={x}
                cy={y}
                r={h.traumaLevel === 'Level-I' ? 8 : 5.5}
                fill={readinessColor(h.readinessState)}
                stroke="#070B14"
                strokeWidth={2}
                className={onHospitalClick ? 'cursor-pointer' : ''}
                onClick={() => onHospitalClick?.(h)}
              >
                <title>{`${h.shortName} (${h.traumaLevel}) · ${h.readinessState} · Cap: ${h.simulatedCapacity}`}</title>
              </circle>
            );
          })}

          {incidents.map((inc) => {
            const [x, y] = svgBounds.project(inc.lat, inc.lng);
            return (
              <circle
                key={inc.id}
                cx={x}
                cy={y}
                r={Math.min(18, 8 + inc.victimCount * 0.35)}
                fill="rgba(239, 68, 68, 0.3)"
                stroke="#EF4444"
                strokeWidth={2}
              >
                <title>{`${inc.label}: ${inc.victimCount} simulated victim(s)`}</title>
              </circle>
            );
          })}

          {animateAmbulances &&
            ambulances.map((amb) => {
              const lat = amb.from[0] + (amb.to[0] - amb.from[0]) * animProgress;
              const lng = amb.from[1] + (amb.to[1] - amb.from[1]) * animProgress;
              const [x, y] = svgBounds.project(lat, lng);
              return <circle key={amb.id} cx={x} cy={y} r={4} fill={amb.color} stroke="#FFFFFF" strokeWidth={1.5} />;
            })}
        </svg>
      )}

      {/* Map legend + offline mode toggle */}
      <div className="absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-3 px-3 py-1.5 bg-[#070B14]/90 border border-slate-800 rounded-md text-[11px] text-slate-300">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500" /> Confirmed
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500" /> Unknown
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-rose-500" /> Unavailable / Incident
        </span>
        <span className="hidden sm:inline text-slate-500">· Synthetic Overlay (Raichur)</span>
      </div>

      {showOfflineToggle && (
        <button
          type="button"
          onClick={() => {
            setTileError(false);
            setOfflineMode((v) => !v);
          }}
          className="absolute top-3 right-3 z-[400] flex items-center gap-1.5 px-2.5 py-1.5 bg-[#070B14]/90 hover:bg-slate-800 border border-slate-700 rounded-md text-[11px] font-medium text-slate-200 transition-colors cursor-pointer"
        >
          {useVectorFallback ? (
            <>
              <WifiOff className="w-3.5 h-3.5 text-amber-400" /> Offline Vector Graph
            </>
          ) : (
            <>
              <Globe className="w-3.5 h-3.5 text-cyan-400" /> OSM Tiles
            </>
          )}
        </button>
      )}
    </div>
  );
};
