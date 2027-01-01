import type { CareerWeights, ScoreFactor } from '../database/schema/index.js';

const FACTOR_ORDER: ScoreFactor[] = ['nem', 'ranking', 'lectora', 'matematica', 'matematica2', 'historia', 'ciencias'];

const round2 = (value: number) => Math.round(value * 100) / 100;

export interface BreakdownRow {
  factor: ScoreFactor | 'historiaOCiencias';
  weight: number;
  score: number;
  contribution: number;
}

const isEitherFactor = (weights: CareerWeights, factor: ScoreFactor) =>
  weights.historiaOCiencias === true && (factor === 'historia' || factor === 'ciencias');

/** Factores que el estudiante debe tener registrados; Historia y Ciencias se tratan aparte cuando basta uno. */
export function requiredFactors(weights: CareerWeights): ScoreFactor[] {
  return FACTOR_ORDER.filter((factor) => weights[factor] > 0 && !isEitherFactor(weights, factor));
}

/** Mayor puntaje entre Historia y Ciencias, o null si no tiene ninguno. */
export function bestOfHistoriaCiencias(scores: Map<ScoreFactor, number>): number | null {
  const values = [scores.get('historia'), scores.get('ciencias')].filter((v): v is number => v !== undefined);
  return values.length > 0 ? Math.max(...values) : null;
}

/** Desglose por factor y puntaje ponderado total. Asume que no faltan puntajes exigidos. */
export function buildBreakdown(weights: CareerWeights, scores: Map<ScoreFactor, number>) {
  const rows: BreakdownRow[] = [];
  let total = 0;
  const add = (factor: BreakdownRow['factor'], weight: number, score: number) => {
    total += (weight * score) / 100;
    rows.push({ factor, weight, score, contribution: round2((weight * score) / 100) });
  };

  for (const factor of requiredFactors(weights)) add(factor, weights[factor], scores.get(factor)!);
  if (weights.historiaOCiencias) {
    add('historiaOCiencias', Math.max(weights.historia, weights.ciencias), bestOfHistoriaCiencias(scores)!);
  }

  return { rows, total: round2(total) };
}
