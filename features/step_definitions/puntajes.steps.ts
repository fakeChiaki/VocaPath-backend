import assert from 'node:assert/strict';
import { Given, Then, When } from '@cucumber/cucumber';
import type { VocaPathWorld } from '../support/world.js';

interface Score {
  factor: string;
  value: number;
  source: string;
}

async function scoresOf(world: VocaPathWorld): Promise<Score[]> {
  const response = await world.call('get', '/scores');
  assert.equal(response.status, 200);
  return response.body;
}

When('el estudiante registra el puntaje {int} en {string}', async function (this: VocaPathWorld, value: number, factor: string) {
  await this.call('put', `/scores/${factor}`, { value });
});

Given('que el estudiante tiene registrado el puntaje {int} en {string}', async function (this: VocaPathWorld, value: number, factor: string) {
  const response = await this.call('put', `/scores/${factor}`, { value });
  assert.equal(response.status, 200);
});

When('el estudiante elimina su puntaje de {string}', async function (this: VocaPathWorld, factor: string) {
  await this.call('delete', `/scores/${factor}`);
});

Then(
  'su puntaje de {string} es {int} con origen {string}',
  async function (this: VocaPathWorld, factor: string, value: number, source: string) {
    const score = (await scoresOf(this)).find((s) => s.factor === factor);
    assert.ok(score, `No hay puntaje de ${factor}`);
    assert.equal(Number(score.value), value);
    assert.equal(score.source, source);
  },
);

Then('{string} ya no aparece en sus puntajes', async function (this: VocaPathWorld, factor: string) {
  assert.equal((await scoresOf(this)).some((s) => s.factor === factor), false);
});

Given('que no tiene registrado un puntaje de {string}', async function (this: VocaPathWorld, factor: string) {
  assert.equal((await scoresOf(this)).some((s) => s.factor === factor), false);
});

Given('que el estudiante tiene registrados los siguientes puntajes:', async function (this: VocaPathWorld, table) {
  for (const row of table.hashes() as { factor: string; puntaje: string }[]) {
    const response = await this.call('put', `/scores/${row.factor}`, { value: Number(row.puntaje) });
    assert.equal(response.status, 200);
  }
});
