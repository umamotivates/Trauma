/**
 * RoadNetworkEngine — Raichur District, Karnataka, India
 * Synthetic graph-based road network using approximate real-world geographical coordinates
 * for towns, taluk headquarters, highway corridors (NH-167, SH-14, SH-20), and river crossings.
 *
 * NOTE: Road segment travel speeds, seasonal flood indicators, and disruptions are simulated
 * research assumptions and NOT verified live traffic feeds.
 */

import { RoadClass, RoadEdge, RoadNetwork, RoadNode, SeasonalRisk } from './types';

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const RAICHUR_NODES: RoadNode[] = [
  { id: 'raichur_city', name: 'Raichur City Hub', lat: 16.2076, lng: 77.3463, taluk: 'Raichur', type: 'town' },
  { id: 'raichur_west', name: 'Raichur NH-167 West', lat: 16.1920, lng: 77.2650, taluk: 'Raichur', type: 'highway_point' },
  { id: 'raichur_north', name: 'Raichur Bypass North', lat: 16.2560, lng: 77.3590, taluk: 'Raichur', type: 'junction' },
  { id: 'raichur_east', name: 'Gillesugur (NH-167 E)', lat: 16.1690, lng: 77.4560, taluk: 'Raichur', type: 'highway_point' },
  { id: 'yeramarus', name: 'Yeramarus', lat: 16.2380, lng: 77.3810, taluk: 'Raichur', type: 'junction' },
  { id: 'chicksugur', name: 'Chicksugur', lat: 16.2980, lng: 77.3720, taluk: 'Raichur', type: 'village' },
  { id: 'shaktinagar', name: 'Shaktinagar (Krishna Bridge)', lat: 16.3480, lng: 77.3620, taluk: 'Raichur', type: 'river_crossing' },
  { id: 'deodurg_cross', name: 'Devadurga Cross', lat: 16.3100, lng: 77.1850, taluk: 'Devadurga', type: 'junction' },
  { id: 'devadurga', name: 'Devadurga Town', lat: 16.4180, lng: 76.9350, taluk: 'Devadurga', type: 'town' },
  { id: 'gabbur', name: 'Gabbur', lat: 16.3450, lng: 77.1200, taluk: 'Devadurga', type: 'village' },
  { id: 'jalahalli', name: 'Jalahalli', lat: 16.3950, lng: 76.7850, taluk: 'Devadurga', type: 'village' },
  { id: 'manvi', name: 'Manvi Town', lat: 15.9935, lng: 77.0510, taluk: 'Manvi', type: 'town' },
  { id: 'manvi_east', name: 'Kallur Junction', lat: 16.0860, lng: 77.2110, taluk: 'Manvi', type: 'junction' },
  { id: 'sirwar', name: 'Sirwar', lat: 16.1780, lng: 77.0220, taluk: 'Sirwar', type: 'town' },
  { id: 'kowtal', name: 'Kowtal', lat: 16.1050, lng: 76.8180, taluk: 'Sirwar', type: 'village' },
  { id: 'potnal', name: 'Potnal', lat: 15.9550, lng: 76.9250, taluk: 'Manvi', type: 'junction' },
  { id: 'pothnal_south', name: 'Pothnal Canal Bridge', lat: 15.9100, lng: 77.0150, taluk: 'Manvi', type: 'river_crossing' },
  { id: 'sindhanur', name: 'Sindhanur Town', lat: 15.7749, lng: 76.7592, taluk: 'Sindhanur', type: 'town' },
  { id: 'jawalgera', name: 'Jawalgera', lat: 15.8750, lng: 76.8350, taluk: 'Sindhanur', type: 'highway_point' },
  { id: 'turvihal', name: 'Turvihal', lat: 15.8910, lng: 76.6450, taluk: 'Sindhanur', type: 'village' },
  { id: 'dhadesugur', name: 'Dhadesugur (Tungabhadra)', lat: 15.6520, lng: 76.8950, taluk: 'Sindhanur', type: 'river_crossing' },
  { id: 'balaganur', name: 'Balaganur', lat: 15.7920, lng: 76.6320, taluk: 'Sindhanur', type: 'village' },
  { id: 'maski', name: 'Maski Town', lat: 15.9592, lng: 76.6522, taluk: 'Maski', type: 'town' },
  { id: 'kavithal', name: 'Kavithal', lat: 16.1220, lng: 76.8090, taluk: 'Sirwar', type: 'junction' },
  { id: 'lingasugur', name: 'Lingasugur Town', lat: 16.1567, lng: 76.5236, taluk: 'Lingasugur', type: 'town' },
  { id: 'mudgal', name: 'Mudgal', lat: 16.0138, lng: 76.4384, taluk: 'Lingasugur', type: 'town' },
  { id: 'hutti', name: 'Hutti Gold Mines', lat: 16.2000, lng: 76.6540, taluk: 'Lingasugur', type: 'town' },
  { id: 'gudur_cross', name: 'Gurugunta Cross', lat: 16.2710, lng: 76.5820, taluk: 'Lingasugur', type: 'junction' },
  { id: 'kurdi', name: 'Kurdi', lat: 16.0790, lng: 76.9680, taluk: 'Manvi', type: 'village' },
  { id: 'hunsihalli', name: 'Hunsihalli Rural', lat: 16.2450, lng: 76.8420, taluk: 'Devadurga', type: 'village' },
  { id: 'idapnur', name: 'Idapnur', lat: 16.0720, lng: 77.3810, taluk: 'Raichur', type: 'village' },
  { id: 'matmari', name: 'Matmari', lat: 15.9950, lng: 77.3100, taluk: 'Raichur', type: 'river_crossing' },
];

type RawEdgeDef = [string, string, RoadClass, SeasonalRisk, string, number?];

const RAW_EDGES: RawEdgeDef[] = [
  // Raichur core & NH-167
  ['raichur_city', 'raichur_west', 'national_highway', 'low', 'NH-167 West'],
  ['raichur_city', 'raichur_north', 'national_highway', 'low', 'Raichur Ring Rd'],
  ['raichur_city', 'yeramarus', 'national_highway', 'low', 'SH-14 North'],
  ['raichur_city', 'raichur_east', 'national_highway', 'low', 'NH-167 East'],
  ['raichur_city', 'manvi_east', 'state_highway', 'moderate', 'SH-20 Kallur Rd'],
  ['raichur_north', 'yeramarus', 'state_highway', 'low', 'Bypass Link'],
  ['yeramarus', 'chicksugur', 'state_highway', 'moderate', 'SH-14 Yeramarus'],
  ['chicksugur', 'shaktinagar', 'state_highway', 'flood_prone', 'Krishna Bridge Approach'],
  ['raichur_north', 'deodurg_cross', 'state_highway', 'moderate', 'SH-19 Devadurga Rd'],
  ['raichur_east', 'idapnur', 'district_road', 'moderate', 'Idapnur Rural Link'],
  ['idapnur', 'matmari', 'rural_road', 'flood_prone', 'Tungabhadra Bank Rd'],
  ['manvi_east', 'idapnur', 'district_road', 'low', 'East Taluk Link'],
  ['manvi_east', 'matmari', 'rural_road', 'flood_prone', 'Matmari Canal Rd'],

  // Raichur -> Manvi -> Sindhanur corridor
  ['raichur_west', 'manvi_east', 'state_highway', 'low', 'SH-20 West'],
  ['raichur_west', 'sirwar', 'district_road', 'moderate', 'Sirwar Direct Rd'],
  ['manvi_east', 'manvi', 'state_highway', 'low', 'SH-20 Manvi'],
  ['manvi_east', 'sirwar', 'district_road', 'moderate', 'Kallur–Sirwar Rd'],
  ['manvi', 'sirwar', 'state_highway', 'low', 'Manvi–Sirwar SH'],
  ['manvi', 'potnal', 'state_highway', 'moderate', 'SH-20 Potnal'],
  ['manvi', 'pothnal_south', 'district_road', 'flood_prone', 'Pothnal Canal Rd'],
  ['manvi', 'kurdi', 'rural_road', 'moderate', 'Kurdi Farm Rd'],
  ['potnal', 'pothnal_south', 'rural_road', 'flood_prone', 'Canal Embankment'],
  ['potnal', 'jawalgera', 'state_highway', 'moderate', 'SH-20 Jawalgera'],
  ['pothnal_south', 'jawalgera', 'district_road', 'flood_prone', 'South Canal Link'],
  ['jawalgera', 'sindhanur', 'state_highway', 'low', 'SH-20 Sindhanur'],
  ['sindhanur', 'dhadesugur', 'state_highway', 'flood_prone', 'Tungabhadra Crossing'],
  ['sindhanur', 'balaganur', 'district_road', 'moderate', 'Balaganur Rd'],
  ['jawalgera', 'turvihal', 'district_road', 'moderate', 'Turvihal Link'],
  ['balaganur', 'turvihal', 'rural_road', 'moderate', 'Rural West Track'],
  ['balaganur', 'maski', 'district_road', 'moderate', 'Maski–Balaganur Rd'],
  ['turvihal', 'maski', 'state_highway', 'low', 'SH-19 Maski Rd'],
  ['potnal', 'maski', 'district_road', 'moderate', 'Potnal–Maski Rd'],

  // Devadurga northern arc
  ['deodurg_cross', 'gabbur', 'state_highway', 'moderate', 'SH-19 Gabbur'],
  ['raichur_north', 'gabbur', 'district_road', 'flood_prone', 'Krishna Valley Rd'],
  ['gabbur', 'devadurga', 'state_highway', 'low', 'SH-19 Devadurga'],
  ['gabbur', 'sirwar', 'district_road', 'moderate', 'Gabbur–Sirwar Rd'],
  ['devadurga', 'jalahalli', 'state_highway', 'moderate', 'SH-15 Jalahalli'],
  ['devadurga', 'hunsihalli', 'district_road', 'moderate', 'Devadurga South'],
  ['jalahalli', 'gudur_cross', 'district_road', 'flood_prone', 'Upper Krishna Rd'],
  ['jalahalli', 'hunsihalli', 'rural_road', 'moderate', 'Hunsihalli Track'],
  ['hunsihalli', 'kavithal', 'district_road', 'moderate', 'Hunsihalli–Kavithal'],
  ['hunsihalli', 'hutti', 'rural_road', 'moderate', 'Rural Mine Rd'],

  // Sirwar -> Kavithal -> Hutti -> Lingasugur -> Maski -> Mudgal
  ['sirwar', 'kurdi', 'district_road', 'moderate', 'Sirwar–Kurdi Rd'],
  ['sirwar', 'kowtal', 'state_highway', 'low', 'SH-20 Kowtal'],
  ['kurdi', 'kowtal', 'rural_road', 'moderate', 'Kurdi Track'],
  ['kowtal', 'kavithal', 'state_highway', 'low', 'Kavithal Link'],
  ['kowtal', 'maski', 'district_road', 'moderate', 'Kowtal–Maski Rd'],
  ['kavithal', 'hutti', 'state_highway', 'low', 'Hutti SH Link'],
  ['kavithal', 'maski', 'district_road', 'moderate', 'Kavithal–Maski'],
  ['hutti', 'lingasugur', 'state_highway', 'low', 'Lingasugur–Hutti SH'],
  ['hutti', 'gudur_cross', 'district_road', 'moderate', 'Gurugunta Rd'],
  ['gudur_cross', 'lingasugur', 'state_highway', 'low', 'SH-15 Lingasugur'],
  ['lingasugur', 'maski', 'state_highway', 'low', 'SH-19 Maski'],
  ['lingasugur', 'mudgal', 'state_highway', 'low', 'Mudgal State Rd'],
  ['mudgal', 'maski', 'district_road', 'moderate', 'Mudgal–Maski Rd'],
  ['mudgal', 'turvihal', 'rural_road', 'flood_prone', 'South Mudgal Track'],
  ['shaktinagar', 'gabbur', 'rural_road', 'flood_prone', 'River Embankment Rd'],
];

const CLASS_SPEED_KMH: Record<RoadClass, number> = {
  national_highway: 72,
  state_highway: 54,
  district_road: 38,
  rural_road: 26,
};

const CLASS_WINDING: Record<RoadClass, number> = {
  national_highway: 1.12,
  state_highway: 1.18,
  district_road: 1.26,
  rural_road: 1.35,
};

export function createDefaultRaichurNetwork(): RoadNetwork {
  const nodeMap = new Map<string, RoadNode>(RAICHUR_NODES.map((n) => [n.id, n]));
  const edges: RoadEdge[] = RAW_EDGES.map(([from, to, roadClass, seasonalRisk, label], idx) => {
    const a = nodeMap.get(from);
    const b = nodeMap.get(to);
    if (!a || !b) {
      throw new Error(`Invalid edge reference: ${from} -> ${to}`);
    }
    const straightKm = haversineKm(a.lat, a.lng, b.lat, b.lng);
    const distanceKm = Math.max(1.5, Number((straightKm * CLASS_WINDING[roadClass]).toFixed(2)));
    return {
      id: `e_${idx + 1}`,
      from,
      to,
      distanceKm,
      baseSpeedKmh: CLASS_SPEED_KMH[roadClass],
      roadClass,
      seasonalRisk,
      isClosed: false,
      isFlooded: false,
      speedMultiplier: 1.0,
      label,
    };
  });

  return {
    region: 'Raichur District, Karnataka, India',
    nodes: RAICHUR_NODES.map((n) => ({ ...n })),
    edges,
    dataSource: 'synthetic_raichur_graph',
    lastVerified: '2026-12-01',
  };
}

export function cloneNetwork(network: RoadNetwork): RoadNetwork {
  return {
    ...network,
    nodes: network.nodes.map((n) => ({ ...n })),
    edges: network.edges.map((e) => ({ ...e })),
  };
}

export function getEdgeTravelTimeMin(edge: RoadEdge): number {
  if (edge.isClosed) return Infinity;
  const floodFactor = edge.isFlooded ? 0.25 : 1.0;
  const effectiveSpeed = Math.max(5, edge.baseSpeedKmh * edge.speedMultiplier * floodFactor);
  return (edge.distanceKm / effectiveSpeed) * 60;
}

export function exportNetworkToGeoJSON(network: RoadNetwork): string {
  const nodeMap = new Map<string, RoadNode>(network.nodes.map((n) => [n.id, n]));
  const features = [
    ...network.nodes.map((n) => ({
      type: 'Feature',
      properties: {
        id: n.id,
        name: n.name,
        taluk: n.taluk,
        nodeType: n.type,
        dataSource: network.dataSource,
      },
      geometry: {
        type: 'Point',
        coordinates: [n.lng, n.lat],
      },
    })),
    ...network.edges.map((e) => {
      const a = nodeMap.get(e.from)!;
      const b = nodeMap.get(e.to)!;
      return {
        type: 'Feature',
        properties: {
          id: e.id,
          label: e.label,
          roadClass: e.roadClass,
          distanceKm: e.distanceKm,
          baseSpeedKmh: e.baseSpeedKmh,
          seasonalRisk: e.seasonalRisk,
          isClosed: e.isClosed,
          isFlooded: e.isFlooded,
        },
        geometry: {
          type: 'LineString',
          coordinates: [
            [a.lng, a.lat],
            [b.lng, b.lat],
          ],
        },
      };
    }),
  ];

  return JSON.stringify(
    {
      type: 'FeatureCollection',
      metadata: {
        region: network.region,
        notice: 'Synthetic research road graph based on approximate Raichur district coordinates. Not verified for live dispatch.',
        lastVerified: network.lastVerified,
      },
      features,
    },
    null,
    2
  );
}

export function findNearestNode(network: RoadNetwork, lat: number, lng: number): RoadNode {
  let best = network.nodes[0];
  let bestDist = Infinity;
  for (const node of network.nodes) {
    const d = haversineKm(lat, lng, node.lat, node.lng);
    if (d < bestDist) {
      bestDist = d;
      best = node;
    }
  }
  return best;
}
