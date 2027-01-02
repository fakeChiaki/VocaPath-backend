import assert from 'node:assert/strict';
import { Given, Then, When } from '@cucumber/cucumber';
import type { VocaPathWorld } from '../support/world.js';

interface Question {
  id: string;
  options: { id: string }[];
}

// Cada pregunta de prueba ofrece una opción por área, en este orden (ver seedCatalog).
const AREAS = ['ingenieria', 'salud', 'derecho'];

async function questionsOf(world: VocaPathWorld): Promise<Question[]> {
  const response = await world.call('get', '/vocational-tests/questions');
  assert.equal(response.status, 200);
  return response.body;
}

async function submit(world: VocaPathWorld, areas: string[]) {
  const questions = await questionsOf(world);
  const answers = areas.map((area, i) => ({ questionId: questions[i]!.id, optionId: questions[i]!.options[AREAS.indexOf(area)]!.id }));
  await world.call('post', '/vocational-tests/attempts', { answers });
}

const times = (count: number, area: string): string[] => Array<string>(count).fill(area);

When('solicita las preguntas del test vocacional', async function (this: VocaPathWorld) {
  await this.call('get', '/vocational-tests/questions');
});

Then('se entregan {int} preguntas', function (this: VocaPathWorld, count: number) {
  assert.equal(this.response.body.length, count);
});

Then('ninguna opción revela su área', function (this: VocaPathWorld) {
  assert.doesNotMatch(JSON.stringify(this.response.body), /areaCode|ingenieria|salud|derecho/);
});

When(
  'responde el test eligiendo {int} opciones de {string} y {int} de {string}',
  async function (this: VocaPathWorld, a: number, first: string, b: number, second: string) {
    await submit(this, [...times(a, first), ...times(b, second)]);
  },
);

When(
  'responde el test eligiendo {int} opciones de {string}, {int} de {string} y {int} de {string}',
  async function (this: VocaPathWorld, a: number, first: string, b: number, second: string, c: number, third: string) {
    await submit(this, [...times(a, first), ...times(b, second), ...times(c, third)]);
  },
);

Then('las áreas principales son {string}', function (this: VocaPathWorld, areas: string) {
  assert.deepEqual(this.response.body.topAreas, areas.split(', '));
});

Then('todas las carreras recomendadas pertenecen a las áreas principales', function (this: VocaPathWorld) {
  const { topAreas, recommendedCareers } = this.response.body as {
    topAreas: string[];
    recommendedCareers: { areaCode: string }[];
  };
  const found = new Set(recommendedCareers.map((c) => c.areaCode));
  assert.deepEqual([...found].sort(), [...topAreas].sort());
});

When('envía respuestas solo para {int} preguntas', async function (this: VocaPathWorld, count: number) {
  await submit(this, times(count, 'salud'));
});

When('responde una pregunta con una opción de otra pregunta', async function (this: VocaPathWorld) {
  const questions = await questionsOf(this);
  const answers = questions.map((q) => ({ questionId: q.id, optionId: q.options[0]!.id }));
  answers[0]!.optionId = questions[1]!.options[0]!.id;
  await this.call('post', '/vocational-tests/attempts', { answers });
});

Given('que el estudiante ya completó el test vocacional', async function (this: VocaPathWorld) {
  await submit(this, times(5, 'salud'));
  assert.equal(this.response.status, 201);
});

When('vuelve a completar el test vocacional', async function (this: VocaPathWorld) {
  await submit(this, times(5, 'derecho'));
  assert.equal(this.response.status, 201);
});

Then(
  'su historial contiene {int} intentos, del más reciente al más antiguo',
  async function (this: VocaPathWorld, count: number) {
    const { body } = await this.call('get', '/vocational-tests/attempts');
    assert.equal(body.length, count);
    assert.deepEqual(body.map((a: { topAreas: string[] }) => a.topAreas), [['derecho'], ['salud']]);
  },
);
