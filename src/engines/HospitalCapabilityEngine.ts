/**
 * HospitalCapabilityEngine
 * Provides 18 editable synthetic hospital profiles across Raichur district, Karnataka.
 *
 * IMPORTANT: All facility capabilities, capacities, delays, and reliability figures below are
 * SYNTHETIC RESEARCH DATA created solely for algorithmic benchmarking and MUST NOT be interpreted
 * as verified real-world hospital capabilities or clinical readiness.
 */

import { CapabilityKey, CapabilityState, HospitalProfile, InjuryCategory, InjuryProfile } from './types';

export const CAPABILITY_LABELS: Record<CapabilityKey, string> = {
  emergencyDept: 'Emergency Dept',
  ctScanner: 'CT Scanner',
  operatingTheatre: 'Operating Theatre',
  icu: 'ICU Care',
  neurosurgery: 'Neurosurgery',
  orthopaedics: 'Orthopaedics',
  bloodBank: 'Blood Bank',
  stabilisation: 'Stabilisation',
};

export const CAPABILITY_KEYS: CapabilityKey[] = [
  'emergencyDept',
  'ctScanner',
  'operatingTheatre',
  'icu',
  'neurosurgery',
  'orthopaedics',
  'bloodBank',
  'stabilisation',
];

export const INJURY_PROFILES: Record<InjuryCategory, InjuryProfile> = {
  head_trauma_tbi: {
    id: 'head_trauma_tbi',
    label: 'Severe Head Trauma (TBI)',
    priority: 1,
    requiredCapabilities: ['emergencyDept', 'ctScanner', 'neurosurgery', 'icu'],
    stabilisationPermitted: true,
    maxDirectBypassMin: 60,
    description: 'Requires CT imaging, neurosurgical assessment, and ICU monitoring.',
  },
  polytrauma_hemorrhage: {
    id: 'polytrauma_hemorrhage',
    label: 'Polytrauma & Hemorrhage',
    priority: 1,
    requiredCapabilities: ['emergencyDept', 'operatingTheatre', 'bloodBank', 'icu'],
    stabilisationPermitted: true,
    maxDirectBypassMin: 45,
    description: 'Requires emergency surgical capability, blood bank, and ICU.',
  },
  spinal_neuro: {
    id: 'spinal_neuro',
    label: 'Suspected Spinal / Neuro Injury',
    priority: 2,
    requiredCapabilities: ['emergencyDept', 'ctScanner', 'neurosurgery'],
    stabilisationPermitted: true,
    maxDirectBypassMin: 75,
    description: 'Requires CT imaging and neurosurgical evaluation.',
  },
  major_orthopaedic: {
    id: 'major_orthopaedic',
    label: 'Major Orthopaedic Fracture',
    priority: 2,
    requiredCapabilities: ['emergencyDept', 'operatingTheatre', 'orthopaedics'],
    stabilisationPermitted: true,
    maxDirectBypassMin: 90,
    description: 'Requires surgical orthopaedic capability and emergency care.',
  },
  moderate_laceration_stabilise: {
    id: 'moderate_laceration_stabilise',
    label: 'Moderate Trauma / Stabilisation',
    priority: 3,
    requiredCapabilities: ['emergencyDept', 'stabilisation'],
    stabilisationPermitted: false,
    maxDirectBypassMin: 120,
    description: 'Can be managed at primary stabilisation-equipped facilities.',
  },
};

export const DEFAULT_SYNTHETIC_HOSPITALS: HospitalProfile[] = [
  {
    id: 'H01',
    name: 'Raichur Institute Trauma Hub (Synthetic)',
    shortName: 'RIMS Trauma Hub',
    taluk: 'Raichur',
    nodeId: 'raichur_city',
    lat: 16.2125,
    lng: 77.3490,
    traumaLevel: 'Level-I',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'confirmed',
      operatingTheatre: 'confirmed',
      icu: 'confirmed',
      neurosurgery: 'confirmed',
      orthopaedics: 'confirmed',
      bloodBank: 'confirmed',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 6,
    totalIcuBeds: 18,
    referralDelayMin: 18,
    prepDelayMin: 8,
    lastVerified: '2026-12-18',
    dataReliability: 0.94,
    readinessState: 'confirmed',
    isSynthetic: true,
  },
  {
    id: 'H02',
    name: 'Navodaya Tertiary Teaching Care (Synthetic)',
    shortName: 'Navodaya Tertiary',
    taluk: 'Raichur',
    nodeId: 'yeramarus',
    lat: 16.2355,
    lng: 77.3865,
    traumaLevel: 'Level-II',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'confirmed',
      operatingTheatre: 'confirmed',
      icu: 'confirmed',
      neurosurgery: 'unknown',
      orthopaedics: 'confirmed',
      bloodBank: 'confirmed',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 5,
    totalIcuBeds: 12,
    referralDelayMin: 22,
    prepDelayMin: 10,
    lastVerified: '2026-12-14',
    dataReliability: 0.86,
    readinessState: 'confirmed',
    isSynthetic: true,
  },
  {
    id: 'H03',
    name: 'Raichur North Multi-Speciality (Synthetic)',
    shortName: 'North Multi-Spec',
    taluk: 'Raichur',
    nodeId: 'raichur_north',
    lat: 16.2595,
    lng: 77.3520,
    traumaLevel: 'Level-II',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'confirmed',
      operatingTheatre: 'confirmed',
      icu: 'confirmed',
      neurosurgery: 'unavailable',
      orthopaedics: 'confirmed',
      bloodBank: 'confirmed',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 4,
    totalIcuBeds: 8,
    referralDelayMin: 25,
    prepDelayMin: 11,
    lastVerified: '2026-12-10',
    dataReliability: 0.82,
    readinessState: 'confirmed',
    isSynthetic: true,
  },
  {
    id: 'H04',
    name: 'Shaktinagar Thermal Hospital (Synthetic)',
    shortName: 'Shaktinagar Hosp',
    taluk: 'Raichur',
    nodeId: 'shaktinagar',
    lat: 16.3455,
    lng: 77.3585,
    traumaLevel: 'Level-III',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'unavailable',
      operatingTheatre: 'confirmed',
      icu: 'unknown',
      neurosurgery: 'unavailable',
      orthopaedics: 'confirmed',
      bloodBank: 'unavailable',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 3,
    totalIcuBeds: 3,
    referralDelayMin: 30,
    prepDelayMin: 12,
    lastVerified: '2026-11-28',
    dataReliability: 0.72,
    readinessState: 'unknown',
    isSynthetic: true,
  },
  {
    id: 'H05',
    name: 'Gillesugur Highway PHC (Synthetic)',
    shortName: 'Gillesugur PHC',
    taluk: 'Raichur',
    nodeId: 'raichur_east',
    lat: 16.1725,
    lng: 77.4590,
    traumaLevel: 'PHC',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'unavailable',
      operatingTheatre: 'unavailable',
      icu: 'unavailable',
      neurosurgery: 'unavailable',
      orthopaedics: 'unavailable',
      bloodBank: 'unavailable',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 2,
    totalIcuBeds: 0,
    referralDelayMin: 35,
    prepDelayMin: 6,
    lastVerified: '2026-11-18',
    dataReliability: 0.65,
    readinessState: 'confirmed',
    isSynthetic: true,
  },
  {
    id: 'H06',
    name: 'Manvi Taluka General Hospital (Synthetic)',
    shortName: 'Manvi Taluka GH',
    taluk: 'Manvi',
    nodeId: 'manvi',
    lat: 15.9960,
    lng: 77.0555,
    traumaLevel: 'Level-III',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'unknown',
      operatingTheatre: 'confirmed',
      icu: 'unknown',
      neurosurgery: 'unavailable',
      orthopaedics: 'confirmed',
      bloodBank: 'confirmed',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 4,
    totalIcuBeds: 4,
    referralDelayMin: 28,
    prepDelayMin: 10,
    lastVerified: '2026-12-08',
    dataReliability: 0.78,
    readinessState: 'confirmed',
    isSynthetic: true,
  },
  {
    id: 'H07',
    name: 'Sirwar Community Health Centre (Synthetic)',
    shortName: 'Sirwar CHC',
    taluk: 'Sirwar',
    nodeId: 'sirwar',
    lat: 16.1810,
    lng: 77.0185,
    traumaLevel: 'CHC',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'unavailable',
      operatingTheatre: 'unknown',
      icu: 'unavailable',
      neurosurgery: 'unavailable',
      orthopaedics: 'unknown',
      bloodBank: 'unavailable',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 3,
    totalIcuBeds: 0,
    referralDelayMin: 34,
    prepDelayMin: 8,
    lastVerified: '2026-11-24',
    dataReliability: 0.68,
    readinessState: 'unknown',
    isSynthetic: true,
  },
  {
    id: 'H08',
    name: 'Sindhanur District Trauma Unit (Synthetic)',
    shortName: 'Sindhanur Trauma',
    taluk: 'Sindhanur',
    nodeId: 'sindhanur',
    lat: 15.7780,
    lng: 76.7625,
    traumaLevel: 'Level-II',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'confirmed',
      operatingTheatre: 'confirmed',
      icu: 'confirmed',
      neurosurgery: 'unknown',
      orthopaedics: 'confirmed',
      bloodBank: 'confirmed',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 5,
    totalIcuBeds: 10,
    referralDelayMin: 24,
    prepDelayMin: 9,
    lastVerified: '2026-12-12',
    dataReliability: 0.85,
    readinessState: 'confirmed',
    isSynthetic: true,
  },
  {
    id: 'H09',
    name: 'Sindhanur Apex Ortho & Neuro (Synthetic)',
    shortName: 'Sindhanur Apex',
    taluk: 'Sindhanur',
    nodeId: 'sindhanur',
    lat: 15.7705,
    lng: 76.7530,
    traumaLevel: 'Level-II',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'confirmed',
      operatingTheatre: 'confirmed',
      icu: 'confirmed',
      neurosurgery: 'confirmed',
      orthopaedics: 'confirmed',
      bloodBank: 'unknown',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 4,
    totalIcuBeds: 8,
    referralDelayMin: 20,
    prepDelayMin: 11,
    lastVerified: '2026-12-16',
    dataReliability: 0.88,
    readinessState: 'confirmed',
    isSynthetic: true,
  },
  {
    id: 'H10',
    name: 'Lingasugur Taluka Hospital (Synthetic)',
    shortName: 'Lingasugur GH',
    taluk: 'Lingasugur',
    nodeId: 'lingasugur',
    lat: 16.1610,
    lng: 76.5260,
    traumaLevel: 'Level-III',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'confirmed',
      operatingTheatre: 'confirmed',
      icu: 'unknown',
      neurosurgery: 'unavailable',
      orthopaedics: 'confirmed',
      bloodBank: 'confirmed',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 4,
    totalIcuBeds: 4,
    referralDelayMin: 29,
    prepDelayMin: 10,
    lastVerified: '2026-12-05',
    dataReliability: 0.76,
    readinessState: 'confirmed',
    isSynthetic: true,
  },
  {
    id: 'H11',
    name: 'Hutti Industrial Trauma Clinic (Synthetic)',
    shortName: 'Hutti Clinic',
    taluk: 'Lingasugur',
    nodeId: 'hutti',
    lat: 16.2025,
    lng: 76.6575,
    traumaLevel: 'Level-III',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'unavailable',
      operatingTheatre: 'confirmed',
      icu: 'confirmed',
      neurosurgery: 'unavailable',
      orthopaedics: 'confirmed',
      bloodBank: 'unknown',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 3,
    totalIcuBeds: 4,
    referralDelayMin: 32,
    prepDelayMin: 9,
    lastVerified: '2026-12-02',
    dataReliability: 0.74,
    readinessState: 'confirmed',
    isSynthetic: true,
  },
  {
    id: 'H12',
    name: 'Devadurga CHC (Synthetic)',
    shortName: 'Devadurga CHC',
    taluk: 'Devadurga',
    nodeId: 'devadurga',
    lat: 16.4210,
    lng: 76.9390,
    traumaLevel: 'CHC',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'unavailable',
      operatingTheatre: 'unavailable',
      icu: 'unavailable',
      neurosurgery: 'unavailable',
      orthopaedics: 'unknown',
      bloodBank: 'unavailable',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 3,
    totalIcuBeds: 0,
    referralDelayMin: 36,
    prepDelayMin: 8,
    lastVerified: '2026-11-22',
    dataReliability: 0.64,
    readinessState: 'confirmed',
    isSynthetic: true,
  },
  {
    id: 'H13',
    name: 'Maski Community Health Centre (Synthetic)',
    shortName: 'Maski CHC',
    taluk: 'Maski',
    nodeId: 'maski',
    lat: 15.9620,
    lng: 76.6560,
    traumaLevel: 'CHC',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'unavailable',
      operatingTheatre: 'unknown',
      icu: 'unavailable',
      neurosurgery: 'unavailable',
      orthopaedics: 'unavailable',
      bloodBank: 'unavailable',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 2,
    totalIcuBeds: 0,
    referralDelayMin: 34,
    prepDelayMin: 7,
    lastVerified: '2026-11-26',
    dataReliability: 0.62,
    readinessState: 'unknown',
    isSynthetic: true,
  },
  {
    id: 'H14',
    name: 'Mudgal Rural Stabilisation Unit (Synthetic)',
    shortName: 'Mudgal PHC',
    taluk: 'Lingasugur',
    nodeId: 'mudgal',
    lat: 16.0170,
    lng: 76.4415,
    traumaLevel: 'PHC',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'unavailable',
      operatingTheatre: 'unavailable',
      icu: 'unavailable',
      neurosurgery: 'unavailable',
      orthopaedics: 'unavailable',
      bloodBank: 'unavailable',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 2,
    totalIcuBeds: 0,
    referralDelayMin: 40,
    prepDelayMin: 6,
    lastVerified: '2026-11-12',
    dataReliability: 0.58,
    readinessState: 'unknown',
    isSynthetic: true,
  },
  {
    id: 'H15',
    name: 'Kowtal Rural PHC (Synthetic)',
    shortName: 'Kowtal PHC',
    taluk: 'Sirwar',
    nodeId: 'kowtal',
    lat: 16.1085,
    lng: 76.8220,
    traumaLevel: 'PHC',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'unavailable',
      operatingTheatre: 'unavailable',
      icu: 'unavailable',
      neurosurgery: 'unavailable',
      orthopaedics: 'unavailable',
      bloodBank: 'unavailable',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 2,
    totalIcuBeds: 0,
    referralDelayMin: 38,
    prepDelayMin: 7,
    lastVerified: '2026-11-15',
    dataReliability: 0.6,
    readinessState: 'confirmed',
    isSynthetic: true,
  },
  {
    id: 'H16',
    name: 'Gabbur Primary Care Post (Synthetic)',
    shortName: 'Gabbur PHC',
    taluk: 'Devadurga',
    nodeId: 'gabbur',
    lat: 16.3485,
    lng: 77.1235,
    traumaLevel: 'PHC',
    capabilities: {
      emergencyDept: 'unknown',
      ctScanner: 'unavailable',
      operatingTheatre: 'unavailable',
      icu: 'unavailable',
      neurosurgery: 'unavailable',
      orthopaedics: 'unavailable',
      bloodBank: 'unavailable',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 2,
    totalIcuBeds: 0,
    referralDelayMin: 42,
    prepDelayMin: 7,
    lastVerified: '2026-10-29',
    dataReliability: 0.52,
    readinessState: 'unknown',
    isSynthetic: true,
  },
  {
    id: 'H17',
    name: 'Jawalgera Highway Clinic (Synthetic)',
    shortName: 'Jawalgera Clinic',
    taluk: 'Sindhanur',
    nodeId: 'jawalgera',
    lat: 15.8790,
    lng: 76.8390,
    traumaLevel: 'CHC',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'unavailable',
      operatingTheatre: 'unavailable',
      icu: 'unavailable',
      neurosurgery: 'unavailable',
      orthopaedics: 'unknown',
      bloodBank: 'unavailable',
      stabilisation: 'confirmed',
    },
    simulatedCapacity: 3,
    totalIcuBeds: 0,
    referralDelayMin: 31,
    prepDelayMin: 8,
    lastVerified: '2026-12-01',
    dataReliability: 0.7,
    readinessState: 'confirmed',
    isSynthetic: true,
  },
  {
    id: 'H18',
    name: 'Dhadesugur Riverside Care (Synthetic)',
    shortName: 'Dhadesugur PHC',
    taluk: 'Sindhanur',
    nodeId: 'dhadesugur',
    lat: 15.6565,
    lng: 76.8980,
    traumaLevel: 'PHC',
    capabilities: {
      emergencyDept: 'confirmed',
      ctScanner: 'unavailable',
      operatingTheatre: 'unavailable',
      icu: 'unavailable',
      neurosurgery: 'unavailable',
      orthopaedics: 'unavailable',
      bloodBank: 'unavailable',
      stabilisation: 'unknown',
    },
    simulatedCapacity: 2,
    totalIcuBeds: 0,
    referralDelayMin: 44,
    prepDelayMin: 8,
    lastVerified: '2026-10-19',
    dataReliability: 0.55,
    readinessState: 'unknown',
    isSynthetic: true,
  },
];

export function cloneHospital(h: HospitalProfile): HospitalProfile {
  return {
    ...h,
    capabilities: { ...h.capabilities },
  };
}

export function cloneHospitals(list: HospitalProfile[]): HospitalProfile[] {
  return list.map(cloneHospital);
}

export function cycleCapabilityState(current: CapabilityState): CapabilityState {
  if (current === 'confirmed') return 'unknown';
  if (current === 'unknown') return 'unavailable';
  return 'confirmed';
}

export function hospitalsToCSV(hospitals: HospitalProfile[]): string {
  const headers = [
    'id',
    'name',
    'shortName',
    'taluk',
    'nodeId',
    'lat',
    'lng',
    'traumaLevel',
    'simulatedCapacity',
    'totalIcuBeds',
    'referralDelayMin',
    'prepDelayMin',
    'lastVerified',
    'dataReliability',
    'readinessState',
    ...CAPABILITY_KEYS,
  ];
  const rows = hospitals.map((h) => [
    h.id,
    `"${h.name.replace(/"/g, '""')}"`,
    `"${h.shortName.replace(/"/g, '""')}"`,
    h.taluk,
    h.nodeId,
    h.lat,
    h.lng,
    h.traumaLevel,
    h.simulatedCapacity,
    h.totalIcuBeds,
    h.referralDelayMin,
    h.prepDelayMin,
    h.lastVerified,
    h.dataReliability,
    h.readinessState,
    ...CAPABILITY_KEYS.map((k) => h.capabilities[k]),
  ]);
  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

function parseState(val: string | undefined): CapabilityState {
  const v = (val ?? '').trim().toLowerCase();
  if (v === 'confirmed' || v === 'yes' || v === 'true' || v === '1') return 'confirmed';
  if (v === 'unavailable' || v === 'no' || v === 'false' || v === '0') return 'unavailable';
  return 'unknown';
}

export function parseHospitalsFromCSV(csvText: string): HospitalProfile[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one hospital row.');
  }
  const splitCsvLine = (line: string): string[] => {
    const res: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        res.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    res.push(cur);
    return res;
  };
  const headers = splitCsvLine(lines[0]).map((h) => h.trim());
  const idx = (name: string) => headers.indexOf(name);

  return lines.slice(1).map((line, i) => {
    const cols = splitCsvLine(line);
    const get = (k: string, fallback = '') => {
      const pos = idx(k);
      return pos >= 0 && cols[pos] !== undefined ? cols[pos].trim() : fallback;
    };
    const capabilities = {} as Record<CapabilityKey, CapabilityState>;
    for (const k of CAPABILITY_KEYS) {
      capabilities[k] = parseState(get(k, 'unknown'));
    }
    return {
      id: get('id', `IMP_${i + 1}`),
      name: get('name', `Imported Hospital ${i + 1}`),
      shortName: get('shortName', get('id', `IMP_${i + 1}`)),
      taluk: get('taluk', 'Raichur'),
      nodeId: get('nodeId', 'raichur_city'),
      lat: Number(get('lat', '16.2076')) || 16.2076,
      lng: Number(get('lng', '77.3463')) || 77.3463,
      traumaLevel: (get('traumaLevel', 'Level-III') as HospitalProfile['traumaLevel']) || 'Level-III',
      capabilities,
      simulatedCapacity: Math.max(1, Number(get('simulatedCapacity', '3')) || 3),
      totalIcuBeds: Math.max(0, Number(get('totalIcuBeds', '2')) || 0),
      referralDelayMin: Math.max(0, Number(get('referralDelayMin', '25')) || 25),
      prepDelayMin: Math.max(0, Number(get('prepDelayMin', '10')) || 10),
      lastVerified: get('lastVerified', new Date().toISOString().slice(0, 10)),
      dataReliability: Math.min(1, Math.max(0, Number(get('dataReliability', '0.7')) || 0.7)),
      readinessState: parseState(get('readinessState', 'unknown')),
      isSynthetic: true,
    };
  });
}

export function parseHospitalsFromJSON(jsonText: string): HospitalProfile[] {
  const parsed = JSON.parse(jsonText);
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('JSON must be a non-empty array of hospital profiles.');
  }
  return parsed.map((item, i) => {
    const capabilities = {} as Record<CapabilityKey, CapabilityState>;
    for (const k of CAPABILITY_KEYS) {
      capabilities[k] = parseState(item?.capabilities?.[k]);
    }
    return {
      id: String(item.id ?? `IMP_${i + 1}`),
      name: String(item.name ?? `Imported Hospital ${i + 1}`),
      shortName: String(item.shortName ?? item.id ?? `IMP_${i + 1}`),
      taluk: String(item.taluk ?? 'Raichur'),
      nodeId: String(item.nodeId ?? 'raichur_city'),
      lat: Number(item.lat ?? 16.2076),
      lng: Number(item.lng ?? 77.3463),
      traumaLevel: item.traumaLevel ?? 'Level-III',
      capabilities,
      simulatedCapacity: Math.max(1, Number(item.simulatedCapacity ?? 3)),
      totalIcuBeds: Math.max(0, Number(item.totalIcuBeds ?? 2)),
      referralDelayMin: Math.max(0, Number(item.referralDelayMin ?? 25)),
      prepDelayMin: Math.max(0, Number(item.prepDelayMin ?? 10)),
      lastVerified: String(item.lastVerified ?? new Date().toISOString().slice(0, 10)),
      dataReliability: Math.min(1, Math.max(0, Number(item.dataReliability ?? 0.7))),
      readinessState: parseState(item.readinessState),
      isSynthetic: true,
    };
  });
}
