import assert from 'node:assert/strict';
import { Given, Then, When } from '@cucumber/cucumber';
import type { VocaPathWorld } from '../support/world.js';

interface CareerDetail {
  cutoffScore: number | null;
  weights: Record<string, number | boolean>;
}

async function careerOf(world: VocaPathWorld, name: string): Promise<CareerDetail> {
  const response = await world.call('get', `/careers/${await world.careerId(name)}`);
  assert.equal(response.status, 200);
  return response.body;
}

/** Factores que la carrera pide; con Historia o Ciencias basta con registrar uno de los dos. */
function requiredFactors(career: CareerDetail): string[] {
  const either = career.weights.historiaOCiencias === true;
  const factors = Object.entries(career.weights)
    .filter(([factor, weight]) => typeof weight === 'number' && weight > 0 && !(either && factor === 'ciencias'))
    .map(([factor]) => factor);
  return either && !factors.includes('historia') ? [...factors, 'historia'] : factors;
}

Given('{string} exige un puntaje de {string} mayor a 0', async function (this: VocaPathWorld, career: string, factor: string) {
  assert.ok(Number((await careerOf(this, career)).weights[factor]) > 0);
});

Given(
  'que el estudiante tiene todos los puntajes exigidos por {string} en {float}',
  async function (this: VocaPathWorld, career: string, value: number) {
    for (const factor of requiredFactors(await careerOf(this, career))) {
      const response = await this.call('put', `/scores/${factor}`, { value });
      assert.equal(response.status, 200);
    }
  },
);

Given('el puntaje de corte de {string} es {float}', async function (this: VocaPathWorld, career: string, cutoff: number) {
  assert.equal(Number((await careerOf(this, career)).cutoffScore), cutoff);
});

When('el estudiante simula su postulación a {string}', async function (this: VocaPathWorld, career: string) {
  await this.call('get', `/simulator/${await this.careerId(career)}`);
});

Then(
  'el sistema responde con un código {int} y estado {string}',
  function (this: VocaPathWorld, status: number, simulation: string) {
    assert.equal(this.response.status, status);
    assert.equal(this.response.body.status, simulation);
  },
);

Then('el detalle de puntajes faltantes incluye {string}', function (this: VocaPathWorld, factor: string) {
  assert.ok(this.response.body.missingFactors.includes(factor), JSON.stringify(this.response.body));
});

Then('el estado de la simulación es {string}', function (this: VocaPathWorld, status: string) {
  assert.equal(this.response.status, 200);
  assert.equal(this.response.body.status, status, JSON.stringify(this.response.body));
});

Then('el puntaje ponderado es {float}', function (this: VocaPathWorld, score: number) {
  assert.equal(this.response.body.weightedScore, score);
});

interface BreakdownRow {
  factor: string;
  weight: number;
  score: number;
  contribution: number;
}

Then(
  'el desglose incluye {string} con ponderación {int}, puntaje {int} y aporte {int}',
  function (this: VocaPathWorld, factor: string, weight: number, score: number, contribution: number) {
    const row = (this.response.body.breakdown as BreakdownRow[]).find((r) => r.factor === factor);
    assert.ok(row, `El desglose no incluye ${factor}`);
    assert.deepEqual({ weight: row.weight, score: row.score, contribution: row.contribution }, { weight, score, contribution });
  },
);

Then('la suma de los aportes del desglose es {int}', function (this: VocaPathWorld, total: number) {
  const sum = (this.response.body.breakdown as BreakdownRow[]).reduce((acc, r) => acc + r.contribution, 0);
  assert.equal(Math.round(sum * 100) / 100, total);
});
