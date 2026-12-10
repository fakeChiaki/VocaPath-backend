import { describe, expect, it } from 'vitest';
import type { CareerWeights, ScoreFactor } from '../database/schema/index.js';
import { bestOfHistoriaCiencias, buildBreakdown, requiredFactors } from './breakdown.js';

const weights = (partial: Partial<CareerWeights>): CareerWeights => ({
  nem: 0,
  ranking: 0,
  lectora: 0,
  matematica: 0,
  matematica2: 0,
  historia: 0,
  ciencias: 0,
  ...partial,
});

const scores = (entries: Partial<Record<ScoreFactor, number>>) => new Map(Object.entries(entries) as [ScoreFactor, number][]);

describe('requiredFactors', () => {
  it('lista solo los factores con ponderación y respeta el orden estándar', () => {
    expect(requiredFactors(weights({ ciencias: 20, nem: 10, matematica: 70 }))).toEqual(['nem', 'matematica', 'ciencias']);
  });

  it('excluye Historia y Ciencias cuando basta con uno de los dos', () => {
    expect(requiredFactors(weights({ nem: 80, historia: 10, ciencias: 10, historiaOCiencias: true }))).toEqual(['nem']);
  });
});

describe('bestOfHistoriaCiencias', () => {
  it('devuelve el mayor de los dos, el único que exista o null', () => {
    expect(bestOfHistoriaCiencias(scores({ historia: 600, ciencias: 800 }))).toBe(800);
    expect(bestOfHistoriaCiencias(scores({ historia: 600 }))).toBe(600);
    expect(bestOfHistoriaCiencias(scores({ nem: 700 }))).toBeNull();
  });
});

describe('buildBreakdown', () => {
  it('suma los aportes y redondea el total a dos decimales', () => {
    const { rows, total } = buildBreakdown(weights({ nem: 33, ranking: 67 }), scores({ nem: 701, ranking: 702 }));

    expect(rows.map((r) => r.contribution)).toEqual([231.33, 470.34]);
    expect(total).toBe(701.67);
  });

  it('calcula el total con los aportes sin redondear para no acumular error', () => {
    const { total } = buildBreakdown(weights({ nem: 33, ranking: 33, lectora: 34 }), scores({ nem: 1, ranking: 1, lectora: 1 }));

    expect(total).toBe(1);
  });

  it('incluye la fila Historia o Ciencias al final con el mayor puntaje', () => {
    const { rows, total } = buildBreakdown(
      weights({ nem: 90, historia: 10, ciencias: 5, historiaOCiencias: true }),
      scores({ nem: 1000, historia: 500, ciencias: 900 }),
    );

    expect(rows.at(-1)).toEqual({ factor: 'historiaOCiencias', weight: 10, score: 900, contribution: 90 });
    expect(total).toBe(990);
  });
});
