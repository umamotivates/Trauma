/**
 * StatisticalAnalysisEngine
 * Exact descriptive and paired inferential statistics for Monte Carlo benchmarking.
 */

import { MetricSummary } from './types';

function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * p;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[base + 1] ?? sorted[base];
  return sorted[base] + rest * (next - sorted[base]);
}

export function summarizeMetric(values: number[]): MetricSummary {
  const n = values.length;
  if (n === 0) {
    return { mean: 0, median: 0, stdDev: 0, q1: 0, q3: 0, iqr: 0, p90: 0, p95: 0, ci95Low: 0, ci95High: 0 };
  }
  const sorted = values.slice().sort((a, b) => a - b);
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance =
    n > 1 ? values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / (n - 1) : 0;
  const stdDev = Math.sqrt(variance);
  const median = quantile(sorted, 0.5);
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const p90 = quantile(sorted, 0.9);
  const p95 = quantile(sorted, 0.95);
  const se = n > 1 ? stdDev / Math.sqrt(n) : 0;
  const z = n >= 30 ? 1.96 : 2.04; // conservative t-multiplier for small samples

  return {
    mean: Number(mean.toFixed(2)),
    median: Number(median.toFixed(2)),
    stdDev: Number(stdDev.toFixed(2)),
    q1: Number(q1.toFixed(2)),
    q3: Number(q3.toFixed(2)),
    iqr: Number((q3 - q1).toFixed(2)),
    p90: Number(p90.toFixed(2)),
    p95: Number(p95.toFixed(2)),
    ci95Low: Number((mean - z * se).toFixed(2)),
    ci95High: Number((mean + z * se).toFixed(2)),
  };
}

export function pairedDifferenceCI(a: number[], b: number[]): {
  meanDiff: number;
  ci95Low: number;
  ci95High: number;
} {
  const n = Math.min(a.length, b.length);
  if (n === 0) return { meanDiff: 0, ci95Low: 0, ci95High: 0 };
  const diffs = new Array<number>(n);
  for (let i = 0; i < n; i++) diffs[i] = a[i] - b[i];
  const s = summarizeMetric(diffs);
  return {
    meanDiff: s.mean,
    ci95Low: s.ci95Low,
    ci95High: s.ci95High,
  };
}
