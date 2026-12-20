/**
 * ClassicalRoutingEngine
 * True implementations of Dijkstra's algorithm and A* search (admissible Haversine heuristic).
 * Includes k-alternative route computation and optional best-effort OSRM lookup with
 * guaranteed offline fallback to the local graph engine.
 */

import { getEdgeTravelTimeMin, haversineKm } from './RoadNetworkEngine';
import { RoadEdge, RoadNetwork, RoadNode, RouteResult } from './types';

interface AdjEntry {
  to: string;
  edge: RoadEdge;
  timeMin: number;
}

function buildAdjacency(
  network: RoadNetwork,
  edgePenalties?: Record<string, number>
): { adj: Map<string, AdjEntry[]>; nodeMap: Map<string, RoadNode> } {
  const nodeMap = new Map<string, RoadNode>(network.nodes.map((n) => [n.id, n]));
  const adj = new Map<string, AdjEntry[]>();
  for (const n of network.nodes) {
    adj.set(n.id, []);
  }
  for (const e of network.edges) {
    if (e.isClosed) continue;
    const baseTime = getEdgeTravelTimeMin(e);
    if (!Number.isFinite(baseTime)) continue;
    const pen = edgePenalties?.[e.id] ?? 1.0;
    const timeMin = baseTime * pen;
    adj.get(e.from)?.push({ to: e.to, edge: e, timeMin });
    adj.get(e.to)?.push({ to: e.from, edge: e, timeMin });
  }
  return { adj, nodeMap };
}

class MinHeap {
  private data: { id: string; f: number }[] = [];

  get size(): number {
    return this.data.length;
  }

  push(item: { id: string; f: number }): void {
    this.data.push(item);
    this.siftUp(this.data.length - 1);
  }

  pop(): { id: string; f: number } | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    if (this.data.length > 0) {
      this.data[0] = last;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(i: number): void {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.data[p].f <= this.data[i].f) break;
      [this.data[p], this.data[i]] = [this.data[i], this.data[p]];
      i = p;
    }
  }

  private siftDown(i: number): void {
    const n = this.data.length;
    while (true) {
      let smallest = i;
      const l = 2 * i + 1;
      const r = 2 * i + 2;
      if (l < n && this.data[l].f < this.data[smallest].f) smallest = l;
      if (r < n && this.data[r].f < this.data[smallest].f) smallest = r;
      if (smallest === i) break;
      [this.data[i], this.data[smallest]] = [this.data[smallest], this.data[i]];
      i = smallest;
    }
  }
}

export function runShortestPath(
  network: RoadNetwork,
  fromNodeId: string,
  toNodeId: string,
  algorithm: 'dijkstra' | 'astar' = 'astar',
  edgePenalties?: Record<string, number>
): RouteResult {
  const startClock = performance.now();
  const { adj, nodeMap } = buildAdjacency(network, edgePenalties);
  const startNode = nodeMap.get(fromNodeId);
  const goalNode = nodeMap.get(toNodeId);

  if (!startNode || !goalNode) {
    return {
      fromNodeId,
      toNodeId,
      algorithm,
      found: false,
      nodeIds: [],
      coordinates: [],
      edgeIds: [],
      distanceKm: Infinity,
      travelTimeMin: Infinity,
      visitedCount: 0,
      computeTimeMs: performance.now() - startClock,
      sourceLabel: `Local ${algorithm === 'astar' ? 'A*' : 'Dijkstra'} Graph`,
    };
  }

  if (fromNodeId === toNodeId) {
    return {
      fromNodeId,
      toNodeId,
      algorithm,
      found: true,
      nodeIds: [fromNodeId],
      coordinates: [[startNode.lat, startNode.lng]],
      edgeIds: [],
      distanceKm: 0,
      travelTimeMin: 0,
      visitedCount: 1,
      computeTimeMs: performance.now() - startClock,
      sourceLabel: `Local ${algorithm === 'astar' ? 'A*' : 'Dijkstra'} Graph`,
    };
  }

  // Admissible heuristic: maximum possible speed across network (1.2x national highway ~ 86.4 km/h)
  const maxSpeedKmh = Math.max(
    90,
    ...network.edges.map((e) => e.baseSpeedKmh * Math.max(1, e.speedMultiplier))
  );
  const heuristic = (nodeId: string): number => {
    if (algorithm === 'dijkstra') return 0;
    const node = nodeMap.get(nodeId)!;
    const km = haversineKm(node.lat, node.lng, goalNode.lat, goalNode.lng);
    return (km / maxSpeedKmh) * 60;
  };

  const gScore = new Map<string, number>();
  const cameFrom = new Map<string, { prev: string; edge: RoadEdge }>();
  const visited = new Set<string>();
  const heap = new MinHeap();

  gScore.set(fromNodeId, 0);
  heap.push({ id: fromNodeId, f: heuristic(fromNodeId) });

  while (heap.size > 0) {
    const current = heap.pop()!;
    if (visited.has(current.id)) continue;
    visited.add(current.id);

    if (current.id === toNodeId) {
      const nodeIds: string[] = [];
      const edgeIds: string[] = [];
      let dist = 0;
      let trueTime = 0;
      let cur = toNodeId;
      while (cur !== fromNodeId) {
        nodeIds.push(cur);
        const step = cameFrom.get(cur)!;
        edgeIds.push(step.edge.id);
        dist += step.edge.distanceKm;
        trueTime += getEdgeTravelTimeMin(step.edge);
        cur = step.prev;
      }
      nodeIds.push(fromNodeId);
      nodeIds.reverse();
      edgeIds.reverse();
      const coordinates: [number, number][] = nodeIds.map((id) => {
        const n = nodeMap.get(id)!;
        return [n.lat, n.lng];
      });

      return {
        fromNodeId,
        toNodeId,
        algorithm,
        found: true,
        nodeIds,
        coordinates,
        edgeIds,
        distanceKm: Number(dist.toFixed(2)),
        travelTimeMin: Number(trueTime.toFixed(2)),
        visitedCount: visited.size,
        computeTimeMs: Number((performance.now() - startClock).toFixed(3)),
        sourceLabel: `Synthetic Graph (${algorithm === 'astar' ? 'A*' : 'Dijkstra'})`,
      };
    }

    const curG = gScore.get(current.id) ?? Infinity;
    for (const neighbor of adj.get(current.id) ?? []) {
      if (visited.has(neighbor.to)) continue;
      const tentativeG = curG + neighbor.timeMin;
      if (tentativeG < (gScore.get(neighbor.to) ?? Infinity)) {
        gScore.set(neighbor.to, tentativeG);
        cameFrom.set(neighbor.to, { prev: current.id, edge: neighbor.edge });
        heap.push({ id: neighbor.to, f: tentativeG + heuristic(neighbor.to) });
      }
    }
  }

  // No connected path found due to simulated road closures
  return {
    fromNodeId,
    toNodeId,
    algorithm,
    found: false,
    nodeIds: [],
    coordinates: [],
    edgeIds: [],
    distanceKm: Infinity,
    travelTimeMin: Infinity,
    visitedCount: visited.size,
    computeTimeMs: Number((performance.now() - startClock).toFixed(3)),
    hasDisruptedFallback: true,
    sourceLabel: `Disconnected (${algorithm === 'astar' ? 'A*' : 'Dijkstra'})`,
  };
}

/**
 * Computes up to k distinct alternative routes using iterative edge penalization.
 */
export function computeAlternativeRoutes(
  network: RoadNetwork,
  fromNodeId: string,
  toNodeId: string,
  k = 3
): RouteResult[] {
  const results: RouteResult[] = [];
  const seenKeys = new Set<string>();
  const penalties: Record<string, number> = {};

  for (let attempt = 0; attempt < k * 3 && results.length < k; attempt++) {
    const r = runShortestPath(network, fromNodeId, toNodeId, 'astar', penalties);
    if (!r.found) break;
    const key = r.nodeIds.join('>');
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      results.push(r);
    }
    for (const eid of r.edgeIds) {
      penalties[eid] = (penalties[eid] ?? 1.0) * 1.9;
    }
  }
  return results;
}

/**
 * Optional best-effort OSRM public routing check with strict timeout and graceful fallback.
 * Never throws or breaks offline operation.
 */
export async function tryOsrmRoute(
  from: RoadNode,
  to: RoadNode,
  timeoutMs = 3500
): Promise<RouteResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startClock = performance.now();
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return null;
    const data = await resp.json();
    const route = data?.routes?.[0];
    if (!route || !route.geometry?.coordinates) return null;
    const coordinates: [number, number][] = route.geometry.coordinates.map(
      (c: [number, number]) => [c[1], c[0]]
    );
    return {
      fromNodeId: from.id,
      toNodeId: to.id,
      algorithm: 'osrm',
      found: true,
      nodeIds: [from.id, to.id],
      coordinates,
      edgeIds: [],
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      travelTimeMin: Number((route.duration / 60).toFixed(2)),
      visitedCount: coordinates.length,
      computeTimeMs: Number((performance.now() - startClock).toFixed(1)),
      sourceLabel: 'OSRM External Routing (Live)',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Precompute all-pairs shortest path times across active node IDs for fast scenario evaluation.
 */
export function buildTravelTimeLookup(
  network: RoadNetwork,
  sourceNodeIds: string[],
  targetNodeIds: string[]
): Record<string, Record<string, RouteResult>> {
  const uniqueSources = Array.from(new Set(sourceNodeIds));
  const uniqueTargets = Array.from(new Set(targetNodeIds));
  const matrix: Record<string, Record<string, RouteResult>> = {};
  for (const s of uniqueSources) {
    matrix[s] = {};
    for (const t of uniqueTargets) {
      matrix[s][t] = runShortestPath(network, s, t, 'dijkstra');
    }
  }
  return matrix;
}
