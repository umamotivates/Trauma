/**
 * TraumaRoute Q — Core Domain & Mathematical Types
 * All synthetic data is explicitly labeled as unverified research data.
 */

export type CapabilityState = 'confirmed' | 'unavailable' | 'unknown';

export type CapabilityKey =
  | 'emergencyDept'
  | 'ctScanner'
  | 'operatingTheatre'
  | 'icu'
  | 'neurosurgery'
  | 'orthopaedics'
  | 'bloodBank'
  | 'stabilisation';

export type TraumaLevel = 'Level-I' | 'Level-II' | 'Level-III' | 'CHC' | 'PHC';

export type RoadClass = 'national_highway' | 'state_highway' | 'district_road' | 'rural_road';

export type SeasonalRisk = 'low' | 'moderate' | 'flood_prone';

export interface RoadNode {
  id: string;
  name: string;
  lat: number;
  lng: number;
  taluk: string;
  type: 'town' | 'junction' | 'village' | 'highway_point' | 'river_crossing';
}

export interface RoadEdge {
  id: string;
  from: string;
  to: string;
  distanceKm: number;
  baseSpeedKmh: number;
  roadClass: RoadClass;
  seasonalRisk: SeasonalRisk;
  isClosed: boolean;
  isFlooded: boolean;
  speedMultiplier: number; // 0.1 to 1.2
  label: string;
}

export interface RoadNetwork {
  region: string;
  nodes: RoadNode[];
  edges: RoadEdge[];
  dataSource: 'synthetic_raichur_graph';
  lastVerified: string;
}

export interface RouteResult {
  fromNodeId: string;
  toNodeId: string;
  algorithm: 'dijkstra' | 'astar' | 'osrm';
  found: boolean;
  nodeIds: string[];
  coordinates: [number, number][];
  edgeIds: string[];
  distanceKm: number;
  travelTimeMin: number;
  visitedCount: number;
  computeTimeMs: number;
  hasDisruptedFallback?: boolean;
  sourceLabel: string;
}

export interface HospitalProfile {
  id: string;
  name: string;
  shortName: string;
  taluk: string;
  nodeId: string;
  lat: number;
  lng: number;
  traumaLevel: TraumaLevel;
  capabilities: Record<CapabilityKey, CapabilityState>;
  simulatedCapacity: number; // remaining emergency trauma slots
  totalIcuBeds: number;
  referralDelayMin: number;
  prepDelayMin: number;
  lastVerified: string; // ISO date string
  dataReliability: number; // 0 to 1
  readinessState: CapabilityState; // overall readiness
  isSynthetic: true;
}

export type InjuryCategory =
  | 'head_trauma_tbi'
  | 'polytrauma_hemorrhage'
  | 'major_orthopaedic'
  | 'spinal_neuro'
  | 'moderate_laceration_stabilise';

export interface InjuryProfile {
  id: InjuryCategory;
  label: string;
  priority: 1 | 2 | 3; // 1 = highest critical priority
  requiredCapabilities: CapabilityKey[];
  stabilisationPermitted: boolean;
  maxDirectBypassMin: number; // clinical threshold above which stabilisation-first is evaluated
  description: string;
}

export interface Patient {
  id: string;
  label: string;
  incidentId: string;
  nodeId: string;
  lat: number;
  lng: number;
  injuryCategory: InjuryCategory;
  requiredCapabilities: CapabilityKey[];
  priority: 1 | 2 | 3;
  responseDelayMin: number;
  requiresStabilisationFirst: boolean;
}

export interface Ambulance {
  id: string;
  label: string;
  nodeId: string;
  lat: number;
  lng: number;
  capacity: number; // victims per trip
  availableState: CapabilityState; // observed state
  groundTruthAvailable: boolean; // hidden truth
  speedFactor: number;
}

export interface IncidentCluster {
  id: string;
  label: string;
  nodeId: string;
  lat: number;
  lng: number;
  victimCount: number;
  type: ScenarioPresetType;
}

export type ScenarioPresetType =
  | 'single_rural_accident'
  | 'multiple_simultaneous'
  | 'bus_accident'
  | 'highway_pileup'
  | 'flood_emergency'
  | 'rural_disaster';

export interface UncertaintyParameters {
  confirmedReadyProb: number; // default 0.95 (uncalibrated prior)
  unknownReadyProb: number; // default 0.35 (never equated to 1.0)
  freshnessHalfLifeHours: number; // decay factor for stale records
  uncertaintyPenaltyWeight: number; // lambda_u (minutes-equivalent per unit exposure)
  unresolvedPenaltyMin: number; // cost penalty for unresolved / abstained victim
  secondaryTransferBaseMin: number; // fallback inter-hospital transfer if no exact edge
  allowStabilisationFirst: boolean;
  abstainThresholdExposure: number; // max exposure before flagging verification required
  strictEligibility: boolean; // prohibit assigning to known-unavailable facilities
}

export interface DestinationScoreBreakdown {
  hospitalId: string;
  hospitalName: string;
  traumaLevel: TraumaLevel;
  eligibleDirect: boolean;
  eligibleStabilisationFirst: boolean;
  eligibilityReason: string;
  route: RouteResult;
  travelTimeMin: number;
  prepDelayMin: number;
  readinessProbability: number; // P_ready joint across required capabilities
  failureProbability: number; // 1 - P_ready
  expectedReferralDelayMin: number;
  expectedSecondaryTravelMin: number;
  uncertaintyExposure: number; // 0 to 1
  uncertaintyPenaltyMin: number;
  expectedTotalCostMin: number;
  intervalLowMin: number; // 10th percentile illustrative estimate
  intervalHighMin: number; // 90th percentile illustrative estimate
  unknownCapabilities: CapabilityKey[];
  unavailableCapabilities: CapabilityKey[];
  requiresVerification: boolean;
  pathway: 'direct' | 'stabilisation_first' | 'ineligible';
  stabilisationHospitalId?: string;
  stabilisationHospitalName?: string;
  secondaryHospitalId?: string;
  secondaryHospitalName?: string;
  missingDataWarnings: string[];
  selectionReason: string;
}

export interface MissingDataConfig {
  missingCapabilityPct: number; // 0 - 100
  missingReadinessPct: number; // 0 - 100
  outdatedRecordPct: number; // 0 - 100
  unknownAmbulancePct: number; // 0 - 100
  unknownCapacityPct: number; // 0 - 100
  roadFailurePct: number; // 0 - 100
  apiFailureSimulated: boolean;
  commsDisruptionPct: number; // 0 - 100
  pattern: 'random' | 'clustered';
  clusterFocusNodeId?: string;
}

export interface ScenarioData {
  id: string;
  name: string;
  preset: ScenarioPresetType;
  seed: number;
  description: string;
  incidents: IncidentCluster[];
  patients: Patient[];
  /** Hidden ground truth used strictly for post-hoc evaluation */
  groundTruthHospitals: HospitalProfile[];
  /** Incomplete observation supplied to all optimisation algorithms */
  observedHospitals: HospitalProfile[];
  ambulances: Ambulance[];
  roadNetwork: RoadNetwork;
  missingData: MissingDataConfig;
  disruptedEdgeIds: string[];
  travelMatrix: Record<string, Record<string, RouteResult>>; // patient.nodeId -> hospital.id -> RouteResult
  hospitalTransferMatrix: Record<string, Record<string, number>>; // hospitalA -> hospitalB travel min
  costMatrix: Record<string, Record<string, DestinationScoreBreakdown>>; // patient.id -> hospital.id -> score
}

export type AlgorithmId =
  | 'nearest_hospital'
  | 'nearest_eligible'
  | 'greedy_uncertainty'
  | 'classical_min_cost_flow'
  | 'qubo_sa'
  | 'exact_exhaustive';

export interface PatientAssignment {
  patientId: string;
  hospitalId: string | null; // null = explicitly unresolved / escalated
  ambulanceId: string | null;
  status: 'assigned' | 'stabilisation_first' | 'unresolved';
  observedExpectedCostMin: number;
  reason: string;
}

export interface GroundTruthOutcome {
  patientId: string;
  assignedHospitalId: string | null;
  isUnresolved: boolean;
  isUnsuitableObserved: boolean;
  isUnsuitableTruth: boolean;
  triggeredSecondaryTransfer: boolean;
  primaryTravelMin: number;
  prepDelayMin: number;
  referralDelayMin: number;
  secondaryTravelMin: number;
  actualTreatmentAccessMin: number; // includes responseDelayMin
  uncertaintyExposure: number;
}

export interface FeasibilityReport {
  isFeasible: boolean;
  assignmentViolations: number;
  capacityViolations: number;
  ineligibleAssignments: number;
  ambulanceConflicts: number;
  overloadedHospitals: { hospitalId: string; hospitalName: string; assigned: number; capacity: number }[];
  notes: string[];
}

export interface QUBOVariable {
  index: number;
  name: string;
  type: 'assign' | 'unresolved' | 'slack';
  patientId?: string;
  hospitalId?: string;
  slackBit?: number;
  slackWeight?: number;
  linearCost: number;
}

export interface QUBOProblem {
  variables: QUBOVariable[];
  /** Upper-triangular sparse Q entries: key "i,j" with i <= j */
  qMap: Record<string, number>;
  /** Dense matrix (capped for display/small problems) */
  denseMatrix: number[][];
  offset: number;
  penaltyAssign: number;
  penaltyCapacity: number;
  penaltyUnresolved: number;
  numAssignVars: number;
  numUnresolvedVars: number;
  numSlackVars: number;
  numPrunedIneligible: number;
  numQuadraticTerms: number;
  patientEligibleHospitals: Record<string, string[]>;
  hospitalCapacities: Record<string, number>;
  rawSearchSpace: string;
  reducedSearchSpace: string;
}

export interface IsingModel {
  numSpins: number;
  h: number[]; // local fields
  couplings: { i: number; j: number; J: number }[];
  offset: number;
  spinLabels: string[];
}

export interface SAParams {
  initialTemp: number;
  finalTemp: number;
  coolingRate: number;
  iterationsPerRestart: number;
  restarts: number;
  seed: number;
  penaltyAssign: number;
  penaltyCapacity: number;
  penaltyUnresolved: number;
}

export interface SAConvergencePoint {
  step: number;
  iteration: number;
  temperature: number;
  currentEnergy: number;
  bestEnergy: number;
  acceptedCount: number;
  rejectedCount: number;
  violations: number;
  isFeasible: boolean;
}

export interface SASolveResult {
  bestState: number[];
  bestEnergy: number;
  bestFeasibleState: number[] | null;
  bestFeasibleEnergy: number | null;
  foundFeasible: boolean;
  totalIterations: number;
  acceptedTotal: number;
  rejectedTotal: number;
  runtimeMs: number;
  convergence: SAConvergencePoint[];
  restartBestEnergies: { restart: number; energy: number; feasible: boolean }[];
  solverLabel: string;
}

export interface AllocationBenchmarkResult {
  algorithmId: AlgorithmId;
  algorithmName: string;
  shortName: string;
  assignments: PatientAssignment[];
  outcomes: GroundTruthOutcome[];
  feasibility: FeasibilityReport;
  totalTreatmentAccessMin: number; // resolved victims sum
  meanTreatmentAccessMin: number; // resolved victims mean
  meanPenalisedAccessMin: number; // includes unresolved penalty (never hides unresolved!)
  maxWaitTimeMin: number;
  secondaryTransferCount: number;
  secondaryTransferRate: number;
  unsuitableObservedCount: number;
  unsuitableTruthCount: number;
  unsuitableTruthRate: number;
  unresolvedCount: number;
  unresolvedRate: number;
  hospitalLoadBefore: Record<string, number>;
  hospitalLoadAfter: Record<string, number>;
  utilisationRate: number;
  objectiveValue: number;
  runtimeMs: number;
  optimalityGapPct: number | null;
  saDetails?: SASolveResult;
  quboStats?: {
    variables: number;
    slackVars: number;
    prunedIneligible: number;
    energy: number;
    penaltyAssign: number;
    penaltyCapacity: number;
  };
}

export interface MonteCarloConfig {
  numRuns: 100 | 1000 | 5000 | 10000;
  seed: number;
  victimCount: number;
  hospitalCount: number;
  ambulanceCount: number;
  missingDataPct: number;
  roadFailurePct: number;
  pattern: 'random' | 'clustered';
  preset: ScenarioPresetType;
  algorithms: AlgorithmId[];
  unresolvedPenaltyMin: number;
  saIterations: number;
  saRestarts: number;
}

export interface MetricSummary {
  mean: number;
  median: number;
  stdDev: number;
  q1: number;
  q3: number;
  iqr: number;
  p90: number;
  p95: number;
  ci95Low: number;
  ci95High: number;
}

export interface AlgorithmMonteCarloStats {
  algorithmId: AlgorithmId;
  algorithmName: string;
  runs: number;
  meanAccessTime: MetricSummary;
  penalisedAccessTime: MetricSummary;
  maxWaitTime: MetricSummary;
  secondaryTransferRate: MetricSummary;
  unsuitableTruthRate: MetricSummary;
  unresolvedRate: MetricSummary;
  utilisationRate: MetricSummary;
  runtimeMs: MetricSummary;
  capacityViolationFreq: number;
  ambulanceConflictFreq: number;
  feasibleFreq: number;
  winsAgainstNearest: number;
  meanDiffVsQuboSa?: number; // positive means QUBO-SA had lower penalised cost
  diffCi95Low?: number;
  diffCi95High?: number;
  quboWinsVsThis?: number;
  thisWinsVsQubo?: number;
  tiesVsQubo?: number;
}

export interface MonteCarloResult {
  config: MonteCarloConfig;
  completedRuns: number;
  totalElapsedMs: number;
  stats: AlgorithmMonteCarloStats[];
  sampleRuns: {
    runIndex: number;
    seed: number;
    metrics: Record<AlgorithmId, {
      meanAccess: number;
      penalisedAccess: number;
      maxWait: number;
      secondaryTransferRate: number;
      unsuitableRate: number;
      unresolvedRate: number;
      capacityViolations: number;
      runtimeMs: number;
    }>;
  }[];
  cancelled: boolean;
}

export interface QAOASimulationResult {
  numQubits: number;
  circuitDepth: number;
  gamma: number[];
  beta: number[];
  expectedEnergy: number;
  exactMinEnergy: number;
  exactMinBitstring: string;
  approximationRatio: number;
  topStates: {
    bitstring: string;
    probability: number;
    energy: number;
    isExactOptimum: boolean;
  }[];
  runtimeMs: number;
  category: 'quantum_circuit_simulation';
}

export interface UnitTestResult {
  id: string;
  name: string;
  category: string;
  passed: boolean;
  detail: string;
  durationMs: number;
}

export type AppModuleId =
  | 'command_centre'
  | 'road_network'
  | 'hospitals'
  | 'individual_navigator'
  | 'mass_casualty'
  | 'quantum_lab'
  | 'missing_data_lab'
  | 'monte_carlo'
  | 'benchmarking'
  | 'ai_assistant'
  | 'report_generator'
  | 'presentation_mode';
