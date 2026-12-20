/**
 * ScenarioGenerator
 * Builds reproducible emergency scenarios with strict separation between:
 *   1. Hidden groundTruthHospitals (used ONLY for post-hoc evaluation)
 *   2. Incomplete observedHospitals (supplied to every optimisation algorithm)
 */

import { buildTravelTimeLookup } from './ClassicalRoutingEngine';
import {
  CAPABILITY_KEYS,
  DEFAULT_SYNTHETIC_HOSPITALS,
  INJURY_PROFILES,
  cloneHospitals,
} from './HospitalCapabilityEngine';
import { cloneNetwork, createDefaultRaichurNetwork, haversineKm } from './RoadNetworkEngine';
import { SeededRNG } from './rng';
import {
  Ambulance,
  HospitalProfile,
  IncidentCluster,
  InjuryCategory,
  MissingDataConfig,
  Patient,
  RoadNetwork,
  ScenarioData,
  ScenarioPresetType,
  UncertaintyParameters,
} from './types';
import { DEFAULT_UNCERTAINTY_PARAMS, evaluateDestination } from './UncertaintyModel';

export const DEFAULT_MISSING_DATA: MissingDataConfig = {
  missingCapabilityPct: 15,
  missingReadinessPct: 10,
  outdatedRecordPct: 15,
  unknownAmbulancePct: 10,
  unknownCapacityPct: 10,
  roadFailurePct: 0,
  apiFailureSimulated: false,
  commsDisruptionPct: 0,
  pattern: 'random',
};

export interface ScenarioGenOptions {
  preset: ScenarioPresetType;
  seed: number;
  victimCount?: number;
  hospitalCount?: number;
  ambulanceCount?: number;
  baseHospitals?: HospitalProfile[];
  baseNetwork?: RoadNetwork;
  missingData?: Partial<MissingDataConfig>;
  uncertaintyParams?: UncertaintyParameters;
  customAccidentNodeId?: string;
  customInjury?: InjuryCategory;
}

const SCENARIO_META: Record<
  ScenarioPresetType,
  { name: string; description: string; defaultVictims: number; defaultAmbulances: number; incidentNodes: string[] }
> = {
  single_rural_accident: {
    name: 'Single Rural Highway Accident',
    description:
      'One severe road crash near Kowtal / Sirwar corridor where the closest PHC lacks CT and neurosurgical capabilities.',
    defaultVictims: 1,
    defaultAmbulances: 2,
    incidentNodes: ['sirwar'],
  },
  multiple_simultaneous: {
    name: 'Multiple Simultaneous Crashes (20 Victims)',
    description:
      'Three simultaneous collisions across Raichur bypass, Manvi SH-20, and Lingasugur creating competing trauma demand.',
    defaultVictims: 20,
    defaultAmbulances: 10,
    incidentNodes: ['raichur_west', 'manvi_east', 'hutti'],
  },
  bus_accident: {
    name: 'Inter-District Bus Accident',
    description: 'High-casualty passenger bus rollover on SH-20 near Potnal with limited nearby surgical capacity.',
    defaultVictims: 24,
    defaultAmbulances: 12,
    incidentNodes: ['potnal'],
  },
  highway_pileup: {
    name: 'NH-167 Multi-Vehicle Pileup',
    description: 'Fog-induced pileup along NH-167 west of Raichur city requiring coordinated distribution across Level-I/II hubs.',
    defaultVictims: 16,
    defaultAmbulances: 8,
    incidentNodes: ['raichur_west', 'raichur_north'],
  },
  flood_emergency: {
    name: 'Monsoon Flood Road Emergency',
    description:
      'Krishna and Tungabhadra river crossings flooded; rural accidents near Devadurga and Dhadesugur face severed routes.',
    defaultVictims: 18,
    defaultAmbulances: 9,
    incidentNodes: ['gabbur', 'pothnal_south', 'jawalgera'],
  },
  rural_disaster: {
    name: 'Rural Transportation Disaster',
    description:
      'Severe multi-point agricultural transport failure across western Raichur with sparse hospital verification.',
    defaultVictims: 30,
    defaultAmbulances: 14,
    incidentNodes: ['maski', 'turvihal', 'kowtal'],
  },
};

export function getScenarioPresets() {
  return SCENARIO_META;
}

/**
 * Generates hidden ground truth hospital states by probabilistically resolving `unknown`
 * entries in the base synthetic profile.
 */
function buildGroundTruthHospitals(baseHospitals: HospitalProfile[], rng: SeededRNG): HospitalProfile[] {
  const gt = cloneHospitals(baseHospitals);
  for (const h of gt) {
    for (const k of CAPABILITY_KEYS) {
      if (h.capabilities[k] === 'unknown') {
        // Uncalibrated synthetic prior: higher-level trauma centres more likely to actually possess capability
        const prob =
          h.traumaLevel === 'Level-I'
            ? 0.85
            : h.traumaLevel === 'Level-II'
            ? 0.62
            : h.traumaLevel === 'Level-III'
            ? 0.42
            : 0.25;
        h.capabilities[k] = rng.chance(prob) ? 'confirmed' : 'unavailable';
      }
    }
    if (h.readinessState === 'unknown') {
      h.readinessState = rng.chance(0.72) ? 'confirmed' : 'unavailable';
    }
    // Realistic slight operational jitter on delays & capacity
    h.prepDelayMin = Math.max(4, Math.round(h.prepDelayMin + rng.nextRange(-2, 3)));
    h.referralDelayMin = Math.max(12, Math.round(h.referralDelayMin + rng.nextRange(-3, 5)));
  }
  return gt;
}

/**
 * Applies missing data degradation (random or geographically clustered) to produce the
 * OBSERVED hospitals supplied to algorithms. Hidden ground truth is untouched.
 */
function applyMissingDataMask(
  groundTruth: HospitalProfile[],
  missing: MissingDataConfig,
  network: RoadNetwork,
  rng: SeededRNG
): HospitalProfile[] {
  const observed = cloneHospitals(groundTruth);
  const focusNode =
    missing.clusterFocusNodeId
      ? network.nodes.find((n) => n.id === missing.clusterFocusNodeId)
      : rng.pick(network.nodes);

  const effectiveMissingCap = Math.min(100, missing.missingCapabilityPct + missing.commsDisruptionPct * 0.45);
  const effectiveMissingReadiness = Math.min(100, missing.missingReadinessPct + missing.commsDisruptionPct * 0.5);

  for (const h of observed) {
    let localityWeight = 1.0;
    if (missing.pattern === 'clustered' && focusNode) {
      const distKm = haversineKm(h.lat, h.lng, focusNode.lat, focusNode.lng);
      // Higher masking closer to communication blackout focus
      localityWeight = distKm < 30 ? 1.8 : distKm < 55 ? 1.05 : 0.35;
    }

    const capMaskProb = Math.min(1, (effectiveMissingCap / 100) * localityWeight);
    for (const k of CAPABILITY_KEYS) {
      if (rng.chance(capMaskProb)) {
        h.capabilities[k] = 'unknown';
      }
    }

    const readinessProb = Math.min(1, (effectiveMissingReadiness / 100) * localityWeight);
    if (rng.chance(readinessProb)) {
      h.readinessState = 'unknown';
    }

    const outdatedProb = Math.min(1, (missing.outdatedRecordPct / 100) * localityWeight);
    if (rng.chance(outdatedProb)) {
      const staleDays = rng.nextInt(45, 210);
      h.lastVerified = new Date(Date.now() - staleDays * 86400 * 1000).toISOString().slice(0, 10);
      h.dataReliability = Number(Math.max(0.25, h.dataReliability - rng.nextRange(0.18, 0.38)).toFixed(2));
    }

    const unknownCapProb = Math.min(1, (missing.unknownCapacityPct / 100) * localityWeight);
    if (rng.chance(unknownCapProb)) {
      // Conservative observed capacity degradation when live beds unknown
      h.simulatedCapacity = Math.max(1, Math.floor(h.simulatedCapacity * 0.8));
      h.dataReliability = Number(Math.max(0.25, h.dataReliability - 0.1).toFixed(2));
    }
  }
  return observed;
}

export function generateScenario(options: ScenarioGenOptions): ScenarioData {
  const rng = new SeededRNG(options.seed);
  const meta = SCENARIO_META[options.preset];
  const network = cloneNetwork(options.baseNetwork ?? createDefaultRaichurNetwork());

  const missingData: MissingDataConfig = {
    ...DEFAULT_MISSING_DATA,
    ...options.missingData,
  };

  // Flood emergency auto-marks flood-prone edges if not already disrupted
  const disruptedEdgeIds: string[] = [];
  if (options.preset === 'flood_emergency') {
    for (const e of network.edges) {
      if (e.seasonalRisk === 'flood_prone') {
        e.isFlooded = true;
        if (rng.chance(0.45)) {
          e.isClosed = true;
        }
        disruptedEdgeIds.push(e.id);
      }
    }
  }

  // Apply additional random road failure percentage
  if (missingData.roadFailurePct > 0) {
    const p = missingData.roadFailurePct / 100;
    for (const e of network.edges) {
      if (!e.isClosed && rng.chance(p * 0.45)) {
        e.isClosed = true;
        if (!disruptedEdgeIds.includes(e.id)) disruptedEdgeIds.push(e.id);
      } else if (!e.isFlooded && rng.chance(p * 0.35)) {
        e.isFlooded = true;
        if (!disruptedEdgeIds.includes(e.id)) disruptedEdgeIds.push(e.id);
      }
    }
  }

  // Hospital subset selection (2..30 supported by duplicating virtual overflow units if >18)
  const sourceHospitals = options.baseHospitals ?? DEFAULT_SYNTHETIC_HOSPITALS;
  const targetHospCount = Math.max(2, Math.min(30, options.hospitalCount ?? Math.min(10, sourceHospitals.length)));
  let selectedHospitals: HospitalProfile[];
  if (targetHospCount <= sourceHospitals.length) {
    // Always include Raichur hub (H01) and at least one Sindhanur/Lingasugur hub for realistic spread
    const anchor = sourceHospitals.slice(0, 2);
    const rest = rng.shuffle(sourceHospitals.slice(2));
    selectedHospitals = [...anchor, ...rest].slice(0, targetHospCount);
  } else {
    selectedHospitals = cloneHospitals(sourceHospitals);
    let extraIdx = 1;
    while (selectedHospitals.length < targetHospCount) {
      const template = sourceHospitals[(extraIdx - 1) % sourceHospitals.length];
      const node = rng.pick(network.nodes);
      selectedHospitals.push({
        ...template,
        id: `HX${extraIdx}`,
        name: `Overflow Satellite Unit ${extraIdx} (Synthetic)`,
        shortName: `Sat Unit ${extraIdx}`,
        nodeId: node.id,
        lat: Number((node.lat + rng.nextRange(-0.02, 0.02)).toFixed(4)),
        lng: Number((node.lng + rng.nextRange(-0.02, 0.02)).toFixed(4)),
        capabilities: { ...template.capabilities },
        simulatedCapacity: rng.nextInt(2, 5),
      });
      extraIdx++;
    }
  }

  const groundTruthHospitals = buildGroundTruthHospitals(selectedHospitals, rng);
  const observedHospitals = applyMissingDataMask(groundTruthHospitals, missingData, network, rng);

  // Build incidents & victims (1..100)
  const victimCount = Math.max(1, Math.min(100, options.victimCount ?? meta.defaultVictims));
  const incidentNodeIds = options.customAccidentNodeId
    ? [options.customAccidentNodeId]
    : meta.incidentNodes;

  const incidents: IncidentCluster[] = incidentNodeIds.map((nid, idx) => {
    const node = network.nodes.find((n) => n.id === nid) ?? network.nodes[0];
    return {
      id: `INC_${idx + 1}`,
      label: `${node.name} Incident`,
      nodeId: node.id,
      lat: node.lat,
      lng: node.lng,
      victimCount: 0,
      type: options.preset,
    };
  });

  const injuryPool: InjuryCategory[] = [
    'head_trauma_tbi',
    'polytrauma_hemorrhage',
    'major_orthopaedic',
    'spinal_neuro',
    'moderate_laceration_stabilise',
  ];

  const patients: Patient[] = [];
  for (let i = 0; i < victimCount; i++) {
    const inc = incidents[i % incidents.length];
    inc.victimCount += 1;
    const injury: InjuryCategory =
      options.customInjury ??
      (options.preset === 'single_rural_accident'
        ? 'head_trauma_tbi'
        : rng.pick(
            rng.next() < 0.55
              ? ['head_trauma_tbi', 'polytrauma_hemorrhage', 'major_orthopaedic']
              : injuryPool
          ) as InjuryCategory);
    const prof = INJURY_PROFILES[injury];
    patients.push({
      id: `P${String(i + 1).padStart(2, '0')}`,
      label: `Unidentified Victim ${i + 1}`,
      incidentId: inc.id,
      nodeId: inc.nodeId,
      lat: Number((inc.lat + rng.nextRange(-0.008, 0.008)).toFixed(5)),
      lng: Number((inc.lng + rng.nextRange(-0.008, 0.008)).toFixed(5)),
      injuryCategory: injury,
      requiredCapabilities: prof.requiredCapabilities.slice(),
      priority: prof.priority,
      responseDelayMin: Number(rng.nextRange(4, 14).toFixed(1)),
      requiresStabilisationFirst: false,
    });
  }

  // Build simulated ambulances (1..50)
  const ambCount = Math.max(1, Math.min(50, options.ambulanceCount ?? meta.defaultAmbulances));
  const ambulances: Ambulance[] = [];
  const stationNodes = ['raichur_city', 'manvi', 'sindhanur', 'lingasugur', 'sirwar', 'devadurga', 'maski', 'hutti'];
  for (let i = 0; i < ambCount; i++) {
    const nid = stationNodes[i % stationNodes.length];
    const node = network.nodes.find((n) => n.id === nid) ?? network.nodes[0];
    const gtAvail = rng.chance(0.88);
    const isUnknown = rng.chance(missingData.unknownAmbulancePct / 100);
    ambulances.push({
      id: `AMB${String(i + 1).padStart(2, '0')}`,
      label: `Sim Ambulance ${i + 1}`,
      nodeId: node.id,
      lat: Number((node.lat + rng.nextRange(-0.01, 0.01)).toFixed(5)),
      lng: Number((node.lng + rng.nextRange(-0.01, 0.01)).toFixed(5)),
      capacity: i % 3 === 0 ? 2 : 1,
      groundTruthAvailable: gtAvail,
      availableState: isUnknown ? 'unknown' : gtAvail ? 'confirmed' : 'unavailable',
      speedFactor: Number(rng.nextRange(0.92, 1.08).toFixed(2)),
    });
  }

  // Precompute routing matrices (classical graph shortest path)
  const pNodeIds = Array.from(new Set(patients.map((p) => p.nodeId)));
  const hNodeIds = Array.from(new Set(observedHospitals.map((h) => h.nodeId)));
  const nodeTravel = buildTravelTimeLookup(network, pNodeIds, hNodeIds);
  const hospNodeTravel = buildTravelTimeLookup(network, hNodeIds, hNodeIds);

  const travelMatrix: ScenarioData['travelMatrix'] = {};
  for (const pn of pNodeIds) {
    travelMatrix[pn] = {};
    for (const h of observedHospitals) {
      travelMatrix[pn][h.id] = nodeTravel[pn][h.nodeId];
    }
  }

  const hospitalTransferMatrix: Record<string, Record<string, number>> = {};
  for (const h1 of observedHospitals) {
    hospitalTransferMatrix[h1.id] = {};
    for (const h2 of observedHospitals) {
      const r = hospNodeTravel[h1.nodeId][h2.nodeId];
      hospitalTransferMatrix[h1.id][h2.id] = r.found ? r.travelTimeMin : 95;
    }
  }

  // Evaluate observed uncertainty-aware cost matrix (NEVER reads groundTruthHospitals)
  const params = options.uncertaintyParams ?? DEFAULT_UNCERTAINTY_PARAMS;
  const costMatrix: ScenarioData['costMatrix'] = {};
  for (const p of patients) {
    costMatrix[p.id] = {};
    for (const h of observedHospitals) {
      const route = travelMatrix[p.nodeId][h.id];
      costMatrix[p.id][h.id] = evaluateDestination(
        p,
        h,
        route,
        observedHospitals,
        params,
        hospitalTransferMatrix
      );
    }
  }

  return {
    id: `SCN_${options.preset}_${options.seed}_${victimCount}v_${targetHospCount}h`,
    name: meta.name,
    preset: options.preset,
    seed: options.seed,
    description: meta.description,
    incidents,
    patients,
    groundTruthHospitals,
    observedHospitals,
    ambulances,
    roadNetwork: network,
    missingData,
    disruptedEdgeIds,
    travelMatrix,
    hospitalTransferMatrix,
    costMatrix,
  };
}
