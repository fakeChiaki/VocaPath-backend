import { Injectable } from '@nestjs/common';
import { CareersService } from '../careers/careers.service.js';
import type { ScoreFactor } from '../database/schema/index.js';
import { ScoresService } from '../scores/scores.service.js';
import { bestOfHistoriaCiencias, buildBreakdown, requiredFactors, type BreakdownRow } from './breakdown.js';

/* v8 ignore start -- rama de metadatos del compilador */
@Injectable()
/* v8 ignore stop */
export class SimulatorService {
  constructor(
    private readonly careersService: CareersService,
    private readonly scoresService: ScoresService,
  ) {}

  async simulate(userId: string, careerId: string) {
    const career = await this.careersService.findById(careerId);
    const userScores = await this.scoresService.findAll(userId);
    const scoresByFactor = new Map<ScoreFactor, number>(userScores.map((s) => [s.factor, s.value]));

    const summary = {
      id: career.id,
      name: career.name,
      universityName: career.universityName,
      cutoffScore: career.cutoffScore,
    };
    const unscored = { weightedScore: null, breakdown: [] as BreakdownRow[] };

    const missingFactors = requiredFactors(career.weights).filter((factor) => !scoresByFactor.has(factor));
    const missingAnyOf =
      career.weights.historiaOCiencias && bestOfHistoriaCiencias(scoresByFactor) === null ? (['historia', 'ciencias'] as const) : null;

    if (missingFactors.length > 0 || missingAnyOf) {
      return { career: summary, status: 'missing_scores' as const, missingFactors, missingAnyOf, ...unscored };
    }

    if (career.cutoffScore === null) {
      return { career: summary, status: 'cutoff_unavailable' as const, missingFactors: [], missingAnyOf: null, ...unscored };
    }

    const { rows, total } = buildBreakdown(career.weights, scoresByFactor);

    return {
      career: summary,
      status: (total >= career.cutoffScore ? 'success' : 'not_enough') as 'success' | 'not_enough',
      missingFactors: [],
      missingAnyOf: null,
      weightedScore: total,
      breakdown: rows,
    };
  }
}
