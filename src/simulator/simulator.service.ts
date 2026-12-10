import { Injectable } from '@nestjs/common';
import { CareersService } from '../careers/careers.service.js';
import type { ScoreFactor } from '../database/schema/index.js';
import { ScoresService } from '../scores/scores.service.js';

const FACTOR_ORDER: ScoreFactor[] = ['nem', 'ranking', 'lectora', 'matematica', 'matematica2', 'historia', 'ciencias'];

const round2 = (value: number) => Math.round(value * 100) / 100;

export interface BreakdownRow {
  factor: ScoreFactor | 'historiaOCiencias';
  weight: number;
  score: number;
  contribution: number;
}

@Injectable()
export class SimulatorService {
  constructor(
    private readonly careersService: CareersService,
    private readonly scoresService: ScoresService,
  ) {}

  async simulate(userId: string, careerId: string) {
    const career = await this.careersService.findById(careerId);
    const userScores = await this.scoresService.findAll(userId);
    const scoresByFactor = new Map(userScores.map((s) => [s.factor, s.value]));

    const summary = {
      id: career.id,
      name: career.name,
      universityName: career.universityName,
      cutoffScore: career.cutoffScore,
    };

    const { historiaOCiencias, ...factorWeights } = career.weights;
    const requiredFactors = (Object.entries(factorWeights) as [ScoreFactor, number][])
      .filter(([factor, weight]) => weight > 0 && !(historiaOCiencias && (factor === 'historia' || factor === 'ciencias')))
      .map(([factor]) => factor);

    const missingFactors = requiredFactors.filter((factor) => !scoresByFactor.has(factor));
    const historiaCiencias = [scoresByFactor.get('historia'), scoresByFactor.get('ciencias')].filter(
      (v): v is number => v !== undefined,
    );
    const missingAnyOf = historiaOCiencias && historiaCiencias.length === 0 ? (['historia', 'ciencias'] as const) : null;

    if (missingFactors.length > 0 || missingAnyOf) {
      return {
        career: summary,
        status: 'missing_scores' as const,
        missingFactors,
        missingAnyOf,
        weightedScore: null,
        breakdown: [] as BreakdownRow[],
      };
    }

    if (career.cutoffScore === null) {
      return {
        career: summary,
        status: 'cutoff_unavailable' as const,
        missingFactors: [],
        missingAnyOf: null,
        weightedScore: null,
        breakdown: [] as BreakdownRow[],
      };
    }

    let weightedScore = requiredFactors.reduce((sum, factor) => {
      const weight = factorWeights[factor];
      const value = scoresByFactor.get(factor)!;
      return sum + (weight / 100) * value;
    }, 0);
    if (historiaOCiencias) {
      weightedScore += (Math.max(factorWeights.historia, factorWeights.ciencias) / 100) * Math.max(...historiaCiencias);
    }
    const roundedScore = Math.round(weightedScore * 100) / 100;

    const breakdown: BreakdownRow[] = FACTOR_ORDER.filter((factor) => requiredFactors.includes(factor)).map((factor) => {
      const weight = factorWeights[factor];
      const score = scoresByFactor.get(factor)!;
      return { factor, weight, score, contribution: round2((weight * score) / 100) };
    });
    if (historiaOCiencias) {
      const weight = Math.max(factorWeights.historia, factorWeights.ciencias);
      const score = Math.max(...historiaCiencias);
      breakdown.push({ factor: 'historiaOCiencias', weight, score, contribution: round2((weight * score) / 100) });
    }

    return {
      career: summary,
      status: (roundedScore >= career.cutoffScore ? 'success' : 'not_enough') as 'success' | 'not_enough',
      missingFactors: [],
      missingAnyOf: null,
      weightedScore: roundedScore,
      breakdown,
    };
  }
}
