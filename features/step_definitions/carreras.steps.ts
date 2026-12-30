import assert from 'node:assert/strict';
import { Given, Then, When } from '@cucumber/cucumber';
import { addCareers, openTestDb } from '../../test/support/factories.js';
import type { VocaPathWorld } from '../support/world.js';

const UNKNOWN_CAREER = '00000000-0000-4000-8000-000000000000';

async function favoriteNames(world: VocaPathWorld): Promise<string[]> {
  const response = await world.call('get', '/favorites');
  assert.equal(response.status, 200);
  return (response.body as { name: string }[]).map((c) => c.name);
}

When('solicita comparar las carreras {string}', async function (this: VocaPathWorld, ids: string) {
  await this.call('get', `/careers/compare?ids=${ids}`);
});

When(
  'solicita comparar la carrera {string} de {string} con la carrera {string} de {string}',
  async function (this: VocaPathWorld, first: string, firstUniversity: string, second: string, secondUniversity: string) {
    const ids = [await this.careerId(first, firstUniversity), await this.careerId(second, secondUniversity)];
    await this.call('get', `/careers/compare?ids=${ids.join(',')}`);
  },
);

Then('la respuesta contiene exactamente {int} carreras', function (this: VocaPathWorld, count: number) {
  assert.equal(this.response.body.length, count);
});

Given('la carrera {string} no está marcada como favorita', async function (this: VocaPathWorld, name: string) {
  assert.equal((await favoriteNames(this)).includes(name), false);
});

Given('la carrera {string} está marcada como favorita', async function (this: VocaPathWorld, name: string) {
  const response = await this.call('post', `/favorites/${await this.careerId(name)}`);
  assert.equal(response.status, 201);
  this.memory.set('careerId', await this.careerId(name));
});

When('el estudiante marca {string} como favorita dos veces seguidas', async function (this: VocaPathWorld, name: string) {
  const id = await this.careerId(name);
  const statuses = [(await this.call('post', `/favorites/${id}`)).status, (await this.call('post', `/favorites/${id}`)).status];
  this.memory.set('statuses', statuses);
});

Then('ambas peticiones responden con un código {int}', function (this: VocaPathWorld, status: number) {
  assert.deepEqual(this.memory.get('statuses'), [status, status]);
});

Then('el listado de favoritas contiene {string} una sola vez', async function (this: VocaPathWorld, name: string) {
  assert.equal((await favoriteNames(this)).filter((n) => n === name).length, 1);
});

When('el estudiante la desmarca', async function (this: VocaPathWorld) {
  await this.call('delete', `/favorites/${this.memory.get('careerId')}`);
});

Then('{string} ya no aparece en el listado de favoritas', async function (this: VocaPathWorld, name: string) {
  assert.equal((await favoriteNames(this)).includes(name), false);
});

When('el estudiante marca una carrera inexistente como favorita', async function (this: VocaPathWorld) {
  await this.call('post', `/favorites/${UNKNOWN_CAREER}`);
});

Given('el estudiante ya tiene {int} carreras favoritas', async function (this: VocaPathWorld, count: number) {
  const { db, close } = openTestDb();
  const careers = await addCareers(db, count);
  await close();
  for (const career of careers) {
    assert.equal((await this.call('post', `/favorites/${career.id}`)).status, 201);
  }
  this.memory.set('careerId', careers[0].id);
});

When('el estudiante marca {string} como favorita', async function (this: VocaPathWorld, name: string) {
  await this.call('post', `/favorites/${await this.careerId(name)}`);
});

When('el estudiante vuelve a marcar una de sus favoritas', async function (this: VocaPathWorld) {
  await this.call('post', `/favorites/${this.memory.get('careerId')}`);
});

function cutoffDifference(world: VocaPathWorld, name: string) {
  return (world.response.body as { name: string; cutoffDifference?: number | null }[]).find((c) => c.name === name)!
    .cutoffDifference;
}

Then('{string} tiene una diferencia de corte de {float}', function (this: VocaPathWorld, name: string, difference: number) {
  assert.equal(cutoffDifference(this, name), difference);
});

Then('{string} no informa diferencia de corte', function (this: VocaPathWorld, name: string) {
  assert.equal(cutoffDifference(this, name), null);
});
