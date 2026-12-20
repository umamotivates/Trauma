/**
 * UncertaintyModel
 * Transparent uncertainty-aware treatment accessibility objective function.
 *
 * Expected treatment accessibility cost (minutes-equivalent):
 *   C(i, j) = T_travel(i, j) + D_prep(j)
 *           + P_fail(i, j) * (D_ref(j) + T_secondary(j -> best_backup))
 *           + lambda_u * UncertaintyExposure(i, j)
 *
 * Note: P_fail avoids double-counting per-capability delays by taking the joint
 * failure probability across required capabilities:
 *   P_fail = 1 - P_overall_readiness * product_{k in R_i} P_ready(j, k)
 *
 * All probability priors are UNCALIBRATED RESEARCH PARAMETERS, not clinical predictions.
 */

import { CAPABILITY_LABELS, INJURY_PROFILES } from './HospitalCapabilityEngine';
import {
  CapabilityKey,
  DestinationScoreBreakdown,
  HospitalProfile,
  Patient,
  RouteResult,
  UncertaintyParameters,
} from './types';

export const DEFAULT_UNCERTAINTY_PARAMS: UncertaintyParameters = {
  confirmedReadyProb: 0.94,
  unknownReadyProb: 0.35, // NEVER equated to available (1.0)
  freshnessHalfLifeHours: 720, // ~30 days
  uncertaintyPenaltyWeight: 24, // minutes-equivalent per unit exposure
  unresolvedPenaltyMin: 180,
  secondaryTransferBaseMin: 48,
  allowStabilisationFirst: true,
  abstainThresholdExposure: 0.72,
  strictEligibility: true,
};

function computeFreshnessFactor(lastVerifiedIso: string, halfLifeHours: number): number {
  const verifiedTime = Date.parse(lastVerifiedIso);
  if (!Number.isFinite(verifiedTime)) return 0.6;
  const ageHours = Math.max(0, (Date.now() - verifiedTime) / (1000 * 60 * 60));
  // Smooth bounded decay from 1.0 down to 0.55 floor for synthetic historical dates
  const decay = Math.pow(0.5, ageHours / Math.max(24, halfLifeHours * 4));
  return Math.max(0.55, Math.min(1.0, decay));
}

export function findBestSecondaryHospital(
  fromHospital: HospitalProfile,
  allHospitals: HospitalProfile[],
  requiredCapabilities: CapabilityKey[],
  hospitalTransferMatrix?: Record<string, Record<string, number>>,
  fallbackMin = 48
): { hospital: HospitalProfile | null; transferMin: number } {
  let best: HospitalProfile | null = null;
  let bestTime = Infinity;

  for (const h of allHospitals) {
    if (h.id === fromHospital.id) continue;
    const hasAllConfirmed = requiredCapabilities.every((k) => h.capabilities[k] === 'confirmed');
    if (!hasAllConfirmed) continue;
    const t = hospitalTransferMatrix?.[fromHospital.id]?.[h.id] ?? fallbackMin;
    if (t < bestTime) {
      bestTime = t;
      best = h;
    }
  }

  if (best) {
    return { hospital: best, transferMin: Number(bestTime.toFixed(2)) };
  }

  // Fallback: any Level-I/II facility excluding current
  const backup = allHospitals.find(
    (h) => h.id !== fromHospital.id && (h.traumaLevel === 'Level-I' || h.traumaLevel === 'Level-II')
  );
  return {
    hospital: backup ?? null,
    transferMin: backup
      ? Number((hospitalTransferMatrix?.[fromHospital.id]?.[backup.id] ?? fallbackMin).toFixed(2))
      : fallbackMin,
  };
}

export function evaluateDestination(
  patient: Patient,
  hospital: HospitalProfile,
  route: RouteResult,
  allHospitals: HospitalProfile[],
  params: UncertaintyParameters,
  hospitalTransferMatrix?: Record<string, Record<string, number>>
): DestinationScoreBreakdown {
  const required = patient.requiredCapabilities;
  const injuryProfile = INJURY_PROFILES[patient.injuryCategory];
  const unavailableCapabilities = required.filter((k) => hospital.capabilities[k] === 'unavailable');
  const unknownCapabilities = required.filter((k) => hospital.capabilities[k] === 'unknown');

  const isReachable = route.found && Number.isFinite(route.travelTimeMin);
  const travelTimeMin = isReachable ? route.travelTimeMin : 240;

  const hasKnownMissingCap = unavailableCapabilities.length > 0;
  const isKnownClosed = hospital.readinessState === 'unavailable';
  const canStabilise = hospital.capabilities.stabilisation === 'confirmed';

  const eligibleDirect = isReachable && !hasKnownMissingCap && !isKnownClosed;
  const eligibleStabilisationFirst =
    isReachable &&
    !isKnownClosed &&
    params.allowStabilisationFirst &&
    injuryProfile.stabilisationPermitted &&
    canStabilise &&
    hasKnownMissingCap;

  const freshness = computeFreshnessFactor(hospital.lastVerified, params.freshnessHalfLifeHours);
  const reliability = Math.max(0.2, Math.min(1.0, hospital.dataReliability));

  // Readiness probability calculation across required capabilities (never double-counted)
  let jointCapProb = 1.0;
  for (const k of required) {
    const state = hospital.capabilities[k];
    if (state === 'unavailable') {
      jointCapProb = 0;
      break;
    } else if (state === 'confirmed') {
      const p = params.confirmedReadyProb * (0.65 + 0.35 * reliability) * (0.75 + 0.25 * freshness);
      jointCapProb *= Math.max(0.1, Math.min(0.99, p));
    } else {
      // Unknown is strictly modeled using conservative uncalibrated prior
      const p = params.unknownReadyProb * (0.6 + 0.4 * reliability);
      jointCapProb *= Math.max(0.05, Math.min(0.75, p));
    }
  }

  // Overall readiness factor
  const readinessMult =
    hospital.readinessState === 'unavailable'
      ? 0
      : hospital.readinessState === 'confirmed'
      ? 0.96
      : 0.52;

  const readinessProbability = Number(Math.max(0, Math.min(0.99, jointCapProb * readinessMult)).toFixed(4));
  const failureProbability = Number((1 - readinessProbability).toFixed(4));

  const secondary = findBestSecondaryHospital(
    hospital,
    allHospitals,
    required,
    hospitalTransferMatrix,
    params.secondaryTransferBaseMin
  );

  // If stabilisation-first pathway is taken, secondary transfer is certain (P_fail = 1.0)
  const effectiveFailProb = eligibleStabilisationFirst && !eligibleDirect ? 1.0 : failureProbability;

  const expectedReferralDelayMin = Number((effectiveFailProb * hospital.referralDelayMin).toFixed(2));
  const expectedSecondaryTravelMin = Number((effectiveFailProb * secondary.transferMin).toFixed(2));

  // Uncertainty exposure combines unknown ratio, stale data, and low reliability
  const unknownRatio = required.length > 0 ? unknownCapabilities.length / required.length : 0;
  const overallReadinessUnknown = hospital.readinessState === 'unknown' ? 0.25 : 0;
  const reliabilityGap = 1 - reliability;
  const freshnessGap = 1 - freshness;
  const uncertaintyExposure = Number(
    Math.min(1, 0.5 * unknownRatio + overallReadinessUnknown + 0.25 * reliabilityGap + 0.15 * freshnessGap).toFixed(4)
  );
  const uncertaintyPenaltyMin = Number((params.uncertaintyPenaltyWeight * uncertaintyExposure).toFixed(2));

  const expectedTotalCostMin = Number(
    (
      patient.responseDelayMin +
      travelTimeMin +
      hospital.prepDelayMin +
      expectedReferralDelayMin +
      expectedSecondaryTravelMin +
      uncertaintyPenaltyMin
    ).toFixed(2)
  );

  // Illustrative 10–90% interval (conditional on success vs secondary transfer)
  const intervalLowMin = Number((patient.responseDelayMin + travelTimeMin + hospital.prepDelayMin).toFixed(2));
  const intervalHighMin = Number(
    (
      patient.responseDelayMin +
      travelTimeMin +
      hospital.prepDelayMin +
      hospital.referralDelayMin +
      secondary.transferMin +
      uncertaintyPenaltyMin * 0.5
    ).toFixed(2)
  );

  const missingDataWarnings: string[] = [];
  if (!isReachable) missingDataWarnings.push('Road network disconnected due to simulated closures.');
  if (isKnownClosed) missingDataWarnings.push('Facility readiness is marked unavailable.');
  if (hospital.readinessState === 'unknown') {
    missingDataWarnings.push('Overall facility readiness status is unknown (not assumed ready).');
  }
  if (unknownCapabilities.length > 0) {
    missingDataWarnings.push(
      `Unconfirmed required capabilities: ${unknownCapabilities.map((k) => CAPABILITY_LABELS[k]).join(', ')}.`
    );
  }
  if (reliability < 0.65) {
    missingDataWarnings.push(`Low record reliability (${Math.round(reliability * 100)}%).`);
  }
  if (freshness < 0.8) {
    missingDataWarnings.push(`Outdated verification record (${hospital.lastVerified}).`);
  }

  const requiresVerification =
    unknownCapabilities.length > 0 ||
    hospital.readinessState === 'unknown' ||
    uncertaintyExposure >= params.abstainThresholdExposure;

  let pathway: DestinationScoreBreakdown['pathway'] = 'ineligible';
  let eligibilityReason = '';
  if (eligibleDirect) {
    pathway = 'direct';
    eligibilityReason =
      unknownCapabilities.length === 0
        ? 'All required capabilities confirmed; eligible for direct transport.'
        : 'No known missing capabilities; eligible pending verification of unknown resources.';
  } else if (eligibleStabilisationFirst) {
    pathway = 'stabilisation_first';
    eligibilityReason =
      'Lacks definitive capability but offers confirmed emergency stabilisation with planned secondary transfer.';
  } else if (!isReachable) {
    eligibilityReason = 'Unreachable under current road closure conditions.';
  } else if (isKnownClosed) {
    eligibilityReason = 'Excluded: hospital readiness marked unavailable.';
  } else {
    eligibilityReason = `Excluded: lacks ${unavailableCapabilities.map((k) => CAPABILITY_LABELS[k]).join(', ')}.`;
  }

  let selectionReason = '';
  if (pathway === 'direct') {
    selectionReason = `Est. travel ${travelTimeMin.toFixed(1)} min + prep ${hospital.prepDelayMin} min + exp. referral/transfer ${(expectedReferralDelayMin + expectedSecondaryTravelMin).toFixed(1)} min + uncertainty pen. ${uncertaintyPenaltyMin.toFixed(1)} min.`;
  } else if (pathway === 'stabilisation_first') {
    selectionReason = `Stabilisation-first pathway: ${travelTimeMin.toFixed(1)} min to stabilise, then ~${hospital.referralDelayMin + secondary.transferMin} min referral & transfer to ${secondary.hospital?.shortName ?? 'higher centre'}.`;
  } else {
    selectionReason = eligibilityReason;
  }

  return {
    hospitalId: hospital.id,
    hospitalName: hospital.name,
    traumaLevel: hospital.traumaLevel,
    eligibleDirect,
    eligibleStabilisationFirst,
    eligibilityReason,
    route,
    travelTimeMin,
    prepDelayMin: hospital.prepDelayMin,
    readinessProbability,
    failureProbability: effectiveFailProb,
    expectedReferralDelayMin,
    expectedSecondaryTravelMin,
    uncertaintyExposure,
    uncertaintyPenaltyMin,
    expectedTotalCostMin,
    intervalLowMin,
    intervalHighMin,
    unknownCapabilities,
    unavailableCapabilities,
    requiresVerification,
    pathway,
    stabilisationHospitalId: pathway === 'stabilisation_first' ? hospital.id : undefined,
    stabilisationHospitalName: pathway === 'stabilisation_first' ? hospital.shortName : undefined,
    secondaryHospitalId: secondary.hospital?.id,
    secondaryHospitalName: secondary.hospital?.shortName,
    missingDataWarnings,
    selectionReason,
  };
}

/**
 * Generates sensitivity analysis curve varying uncertainty penalty weight (lambda_u)
 * to reveal how rankings shift under risk aversion.
 */
export function runSensitivitySweep(
  patient: Patient,
  hospitals: HospitalProfile[],
  routes: Record<string, RouteResult>,
  baseParams: UncertaintyParameters,
  hospitalTransferMatrix?: Record<string, Record<string, number>>
): { lambda: number; scores: Record<string, number>; winnerId: string }[] {
  const lambdas = [0, 8, 16, 24, 36, 48, 64];
  return lambdas.map((lambda) => {
    const p = { ...baseParams, uncertaintyPenaltyWeight: lambda };
    const scores: Record<string, number> = {};
    let winnerId = '';
    let bestCost = Infinity;
    for (const h of hospitals) {
      const r = routes[h.id];
      if (!r) continue;
      const bd = evaluateDestination(patient, h, r, hospitals, p, hospitalTransferMatrix);
      if (bd.eligibleDirect) {
        scores[h.id] = bd.expectedTotalCostMin;
        if (bd.expectedTotalCostMin < bestCost) {
          bestCost = bd.expectedTotalCostMin;
          winnerId = h.id;
        }
      }
    }
    return { lambda, scores, winnerId };
  });
}
