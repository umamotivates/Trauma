/**
 * FeasibilityValidator & Ground-Truth Evaluator
 * Validates every allocation returned by any classical or quantum-inspired algorithm
 * against the original constraints (assignment, capacity, eligibility, ambulance conflicts)
 * and computes post-hoc performance strictly against hidden groundTruthHospitals.
 */

import { findBestSecondaryHospital } from './UncertaintyModel';
import {
  AlgorithmId,
  AllocationBenchmarkResult,
  FeasibilityReport,
  GroundTruthOutcome,
  PatientAssignment,
  ScenarioData,
  UncertaintyParameters,
} from './types';

export function validateAllocation(
  scenario: ScenarioData,
  assignments: PatientAssignment[],
  enforceStrictEligibility = true
): FeasibilityReport {
  const hospitalMap = new Map(scenario.observedHospitals.map((h) => [h.id, h]));
  const patientMap = new Map(scenario.patients.map((p) => [p.id, p]));
  const ambMap = new Map(scenario.ambulances.map((a) => [a.id, a]));

  const seenPatients = new Set<string>();
  let assignmentViolations = 0;
  let ineligibleAssignments = 0;
  let ambulanceConflicts = 0;

  const hospCounts: Record<string, number> = {};
  const ambCounts: Record<string, number> = {};
  const notes: string[] = [];

  for (const a of assignments) {
    if (seenPatients.has(a.patientId)) {
      assignmentViolations += 1;
      notes.push(`Duplicate assignment for ${a.patientId}`);
    }
    seenPatients.add(a.patientId);

    const patient = patientMap.get(a.patientId);
    if (!patient) {
      assignmentViolations += 1;
      continue;
    }

    if (a.hospitalId !== null && a.status !== 'unresolved') {
      const h = hospitalMap.get(a.hospitalId);
      if (!h) {
        assignmentViolations += 1;
        notes.push(`Unknown hospital ${a.hospitalId} for ${a.patientId}`);
      } else {
        hospCounts[h.id] = (hospCounts[h.id] ?? 0) + 1;
        const score = scenario.costMatrix[patient.id]?.[h.id];
        if (enforceStrictEligibility && score && !score.eligibleDirect && !score.eligibleStabilisationFirst) {
          ineligibleAssignments += 1;
        }
      }
    }

    if (a.ambulanceId) {
      const amb = ambMap.get(a.ambulanceId);
      if (!amb) {
        ambulanceConflicts += 1;
      } else {
        ambCounts[amb.id] = (ambCounts[amb.id] ?? 0) + 1;
        if (amb.availableState === 'unavailable') {
          ambulanceConflicts += 1;
          notes.push(`Unavailable ambulance ${amb.id} dispatched.`);
        }
      }
    }
  }

  for (const p of scenario.patients) {
    if (!seenPatients.has(p.id)) {
      assignmentViolations += 1;
      notes.push(`Missing assignment record for ${p.id}`);
    }
  }

  const overloadedHospitals: FeasibilityReport['overloadedHospitals'] = [];
  let capacityViolations = 0;
  for (const h of scenario.observedHospitals) {
    const assigned = hospCounts[h.id] ?? 0;
    if (assigned > h.simulatedCapacity) {
      const excess = assigned - h.simulatedCapacity;
      capacityViolations += excess;
      overloadedHospitals.push({
        hospitalId: h.id,
        hospitalName: h.shortName,
        assigned,
        capacity: h.simulatedCapacity,
      });
    }
  }

  for (const amb of scenario.ambulances) {
    const used = ambCounts[amb.id] ?? 0;
    if (used > amb.capacity) {
      ambulanceConflicts += used - amb.capacity;
    }
  }

  const isFeasible =
    assignmentViolations === 0 &&
    capacityViolations === 0 &&
    ineligibleAssignments === 0 &&
    ambulanceConflicts === 0;

  return {
    isFeasible,
    assignmentViolations,
    capacityViolations,
    ineligibleAssignments,
    ambulanceConflicts,
    overloadedHospitals,
    notes,
  };
}

/**
 * Assigns simulated ambulances greedily to patient assignments (staged resource allocation)
 * while respecting availability and capacity constraints.
 */
export function attachSimulatedAmbulances(
  scenario: ScenarioData,
  assignments: PatientAssignment[]
): PatientAssignment[] {
  const remainingCap = new Map<string, number>();
  for (const a of scenario.ambulances) {
    // Only dispatch ambulances not known to be unavailable
    remainingCap.set(a.id, a.availableState === 'unavailable' ? 0 : a.capacity);
  }
  return assignments.map((asg) => {
    if (!asg.hospitalId || asg.status === 'unresolved') {
      return { ...asg, ambulanceId: null };
    }
    const preferred = scenario.ambulances.find(
      (amb) => (remainingCap.get(amb.id) ?? 0) > 0 && amb.availableState === 'confirmed'
    );
    const fallback = preferred ?? scenario.ambulances.find((amb) => (remainingCap.get(amb.id) ?? 0) > 0);
    if (fallback) {
      remainingCap.set(fallback.id, (remainingCap.get(fallback.id) ?? 1) - 1);
      return { ...asg, ambulanceId: fallback.id };
    }
    return { ...asg, ambulanceId: null };
  });
}

export function evaluateAgainstGroundTruth(
  algorithmId: AlgorithmId,
  algorithmName: string,
  shortName: string,
  scenario: ScenarioData,
  assignments: PatientAssignment[],
  runtimeMs: number,
  params: UncertaintyParameters,
  extra?: Partial<Pick<AllocationBenchmarkResult, 'optimalityGapPct' | 'saDetails' | 'quboStats'>>
): AllocationBenchmarkResult {
  const patientMap = new Map(scenario.patients.map((p) => [p.id, p]));
  const gtMap = new Map(scenario.groundTruthHospitals.map((h) => [h.id, h]));

  const feasibility = validateAllocation(scenario, assignments, params.strictEligibility);
  const outcomes: GroundTruthOutcome[] = [];

  const hospitalLoadBefore: Record<string, number> = {};
  const hospitalLoadAfter: Record<string, number> = {};
  for (const h of scenario.observedHospitals) {
    hospitalLoadBefore[h.id] = 0;
    hospitalLoadAfter[h.id] = 0;
  }

  let resolvedAccessSum = 0;
  let resolvedCount = 0;
  let penalisedAccessSum = 0;
  let maxWait = 0;
  let secondaryTransferCount = 0;
  let unsuitableObservedCount = 0;
  let unsuitableTruthCount = 0;
  let unresolvedCount = 0;
  let totalCapUsed = 0;

  for (const asg of assignments) {
    const patient = patientMap.get(asg.patientId);
    if (!patient) continue;

    if (!asg.hospitalId || asg.status === 'unresolved') {
      unresolvedCount += 1;
      penalisedAccessSum += params.unresolvedPenaltyMin;
      outcomes.push({
        patientId: patient.id,
        assignedHospitalId: null,
        isUnresolved: true,
        isUnsuitableObserved: false,
        isUnsuitableTruth: false,
        triggeredSecondaryTransfer: false,
        primaryTravelMin: 0,
        prepDelayMin: 0,
        referralDelayMin: 0,
        secondaryTravelMin: 0,
        actualTreatmentAccessMin: params.unresolvedPenaltyMin,
        uncertaintyExposure: 1,
      });
      continue;
    }

    const gtHosp = gtMap.get(asg.hospitalId);
    const obsScore = scenario.costMatrix[patient.id]?.[asg.hospitalId];
    const route = scenario.travelMatrix[patient.nodeId]?.[asg.hospitalId];
    hospitalLoadAfter[asg.hospitalId] = (hospitalLoadAfter[asg.hospitalId] ?? 0) + 1;
    totalCapUsed += 1;

    const isUnsuitableObs = obsScore ? !obsScore.eligibleDirect && !obsScore.eligibleStabilisationFirst : true;
    if (isUnsuitableObs) unsuitableObservedCount += 1;

    if (!gtHosp || !route || !route.found) {
      unresolvedCount += 1;
      penalisedAccessSum += params.unresolvedPenaltyMin;
      outcomes.push({
        patientId: patient.id,
        assignedHospitalId: asg.hospitalId,
        isUnresolved: true,
        isUnsuitableObserved: isUnsuitableObs,
        isUnsuitableTruth: true,
        triggeredSecondaryTransfer: false,
        primaryTravelMin: 0,
        prepDelayMin: 0,
        referralDelayMin: 0,
        secondaryTravelMin: 0,
        actualTreatmentAccessMin: params.unresolvedPenaltyMin,
        uncertaintyExposure: 1,
      });
      continue;
    }

    const truthMissingCap = patient.requiredCapabilities.some((k) => gtHosp.capabilities[k] !== 'confirmed');
    const truthClosed = gtHosp.readinessState !== 'confirmed';
    const needsTransfer = truthMissingCap || truthClosed || asg.status === 'stabilisation_first';

    let referralDelayMin = 0;
    let secondaryTravelMin = 0;
    if (needsTransfer) {
      secondaryTransferCount += 1;
      unsuitableTruthCount += 1;
      referralDelayMin = gtHosp.referralDelayMin;
      const backup = findBestSecondaryHospital(
        gtHosp,
        scenario.groundTruthHospitals,
        patient.requiredCapabilities,
        scenario.hospitalTransferMatrix,
        params.secondaryTransferBaseMin
      );
      secondaryTravelMin = backup.transferMin;
    }

    const actualAccess =
      patient.responseDelayMin +
      route.travelTimeMin +
      gtHosp.prepDelayMin +
      referralDelayMin +
      secondaryTravelMin;

    resolvedCount += 1;
    resolvedAccessSum += actualAccess;
    penalisedAccessSum += actualAccess;
    if (actualAccess > maxWait) maxWait = actualAccess;

    outcomes.push({
      patientId: patient.id,
      assignedHospitalId: asg.hospitalId,
      isUnresolved: false,
      isUnsuitableObserved: isUnsuitableObs,
      isUnsuitableTruth: truthMissingCap || truthClosed,
      triggeredSecondaryTransfer: needsTransfer,
      primaryTravelMin: route.travelTimeMin,
      prepDelayMin: gtHosp.prepDelayMin,
      referralDelayMin,
      secondaryTravelMin,
      actualTreatmentAccessMin: Number(actualAccess.toFixed(2)),
      uncertaintyExposure: obsScore?.uncertaintyExposure ?? 0.5,
    });
  }

  const n = Math.max(1, scenario.patients.length);
  const totalAvailableCapacity = scenario.observedHospitals.reduce((acc, h) => acc + h.simulatedCapacity, 0);

  return {
    algorithmId,
    algorithmName,
    shortName,
    assignments,
    outcomes,
    feasibility,
    totalTreatmentAccessMin: Number(resolvedAccessSum.toFixed(2)),
    meanTreatmentAccessMin: resolvedCount > 0 ? Number((resolvedAccessSum / resolvedCount).toFixed(2)) : params.unresolvedPenaltyMin,
    meanPenalisedAccessMin: Number((penalisedAccessSum / n).toFixed(2)),
    maxWaitTimeMin: Number(maxWait.toFixed(2)),
    secondaryTransferCount,
    secondaryTransferRate: Number(((secondaryTransferCount / n) * 100).toFixed(1)),
    unsuitableObservedCount,
    unsuitableTruthCount,
    unsuitableTruthRate: Number(((unsuitableTruthCount / n) * 100).toFixed(1)),
    unresolvedCount,
    unresolvedRate: Number(((unresolvedCount / n) * 100).toFixed(1)),
    hospitalLoadBefore,
    hospitalLoadAfter,
    utilisationRate: totalAvailableCapacity > 0 ? Number(((Math.min(totalCapUsed, totalAvailableCapacity) / totalAvailableCapacity) * 100).toFixed(1)) : 0,
    objectiveValue: Number(penalisedAccessSum.toFixed(2)),
    runtimeMs: Number(runtimeMs.toFixed(2)),
    optimalityGapPct: extra?.optimalityGapPct ?? null,
    saDetails: extra?.saDetails,
    quboStats: extra?.quboStats,
  };
}
