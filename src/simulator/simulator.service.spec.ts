import { describe, expect, it } from 'vitest';
import type { CareersService } from '../careers/careers.service.js';
import type { ScoresService } from '../scores/scores.service.js';
import { SimulatorService } from './simulator.service.js';

type Weights = Record<string, number | boolean>;

function buildService(career: { cutoffScore: number | null; weights: Weights }, scores: Record<string, number>) {
  const careersService = {
    findById: async () => ({ id: 'career-1', name: 'Medicina', universityName: 'UFRO', ...career }),
  } as unknown as CareersService;
  const scoresService = {
    findAll: async () => Object.entries(scores).map(([factor, value]) => ({ factor, value })),
  } as unknown as ScoresService;
  return new SimulatorService(careersService, scoresService);
}

const MEDICINA: Weights = { nem: 10, ranking: 30, lectora: 15, matematica: 25, matematica2: 0, historia: 0, ciencias: 20 };

describe('SimulatorService.simulate: desglose ponderado', () => {
  it('detalla ponderación, puntaje y aporte de cada factor exigido, en orden estándar', async () => {
    const service = buildService(
      { cutoffScore: 882.3, weights: MEDICINA },
      { ciencias: 750, matematica: 850, lectora: 700, ranking: 900, nem: 800 },
    );

    const result = await service.simulate('user-1', 'career-1');

    expect(result.weightedScore).toBe(817.5);
    expect(result.breakdown).toEqual([
      { factor: 'nem', weight: 10, score: 800, contribution: 80 },
      { factor: 'ranking', weight: 30, score: 900, contribution: 270 },
      { factor: 'lectora', weight: 15, score: 700, contribution: 105 },
      { factor: 'matematica', weight: 25, score: 850, contribution: 212.5 },
      { factor: 'ciencias', weight: 20, score: 750, contribution: 150 },
    ]);
  });

  it('con Historia o Ciencias entrega una sola fila con el mayor de los dos puntajes', async () => {
    const weights: Weights = { nem: 20, ranking: 40, lectora: 10, matematica: 20, historia: 10, ciencias: 10, historiaOCiencias: true };
    const service = buildService(
      { cutoffScore: 650, weights },
      { nem: 1000, ranking: 1000, lectora: 1000, matematica: 1000, historia: 600, ciencias: 800 },
    );

    const result = await service.simulate('user-1', 'career-1');

    expect(result.breakdown.at(-1)).toEqual({ factor: 'historiaOCiencias', weight: 10, score: 800, contribution: 80 });
    expect(result.breakdown).toHaveLength(5);
  });

  it('informa que falta Historia o Ciencias cuando no hay puntaje en ninguna de las dos', async () => {
    const weights: Weights = { nem: 90, historia: 10, ciencias: 10, historiaOCiencias: true };
    const service = buildService({ cutoffScore: 650, weights }, { nem: 800 });

    const result = await service.simulate('user-1', 'career-1');

    expect(result.status).toBe('missing_scores');
    expect(result.missingAnyOf).toEqual(['historia', 'ciencias']);
  });

  it('no entrega desglose cuando faltan puntajes', async () => {
    const service = buildService({ cutoffScore: 882.3, weights: MEDICINA }, { nem: 800 });

    const result = await service.simulate('user-1', 'career-1');

    expect(result.status).toBe('missing_scores');
    expect(result.breakdown).toEqual([]);
  });

  it('no entrega desglose cuando la carrera no publica su corte', async () => {
    const service = buildService(
      { cutoffScore: null, weights: MEDICINA },
      { nem: 800, ranking: 900, lectora: 700, matematica: 850, ciencias: 750 },
    );

    const result = await service.simulate('user-1', 'career-1');

    expect(result.status).toBe('cutoff_unavailable');
    expect(result.breakdown).toEqual([]);
  });
});

describe('SimulatorService.simulate: frontera del puntaje de corte', () => {
  const weights: Weights = { nem: 50, ranking: 50 };

  it('un puntaje ponderado exactamente igual al corte alcanza', async () => {
    const service = buildService({ cutoffScore: 705.4, weights }, { nem: 705.4, ranking: 705.4 });

    expect((await service.simulate('user-1', 'career-1')).status).toBe('success');
  });

  it('un puntaje ponderado apenas bajo el corte no alcanza', async () => {
    const service = buildService({ cutoffScore: 705.4, weights }, { nem: 705.39, ranking: 705.39 });

    expect((await service.simulate('user-1', 'career-1')).status).toBe('not_enough');
  });
});
