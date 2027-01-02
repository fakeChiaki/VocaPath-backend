import assert from 'node:assert/strict';
import { Given, Then, When } from '@cucumber/cucumber';
import { addPaesDate, openTestDb, type TestDb } from '../../test/support/factories.js';
import type { VocaPathWorld } from '../support/world.js';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

interface CareerItem {
  name: string;
  universityName: string;
}

const careersOf = (world: VocaPathWorld) => world.response.body as CareerItem[];
const names = (world: VocaPathWorld) => careersOf(world).map((c) => c.name);

async function universityId(world: VocaPathWorld, name: string): Promise<string> {
  const response = await world.call('get', '/universities');
  const university = (response.body as { id: string; name: string }[]).find((u) => u.name === name);
  assert.ok(university, `No existe la universidad ${name}`);
  return university.id;
}

async function withDb(action: (db: TestDb) => Promise<unknown>) {
  const { db, close } = openTestDb();
  await action(db);
  await close();
}

// UC08 Buscar y revisar carreras

When('busca carreras con el término {string}', async function (this: VocaPathWorld, term: string) {
  await this.call('get', `/careers?search=${encodeURIComponent(term)}`);
});

Then('el listado incluye {string}', function (this: VocaPathWorld, name: string) {
  assert.ok(names(this).includes(name), JSON.stringify(names(this)));
});

Then('el listado incluye {string} e {string}', function (this: VocaPathWorld, first: string, second: string) {
  assert.ok(names(this).includes(first) && names(this).includes(second), JSON.stringify(names(this)));
});

Then('el listado no incluye {string}', function (this: VocaPathWorld, name: string) {
  assert.equal(names(this).includes(name), false);
});

Then('el listado de carreras está vacío', function (this: VocaPathWorld) {
  assert.deepEqual(this.response.body, []);
});

When('revisa la ficha de {string}', async function (this: VocaPathWorld, name: string) {
  await this.call('get', `/careers/${await this.careerId(name)}`);
});

Then('la ficha incluye la universidad, el área y las ponderaciones', function (this: VocaPathWorld) {
  const { universityName, areaLabel, weights } = this.response.body;
  assert.equal(universityName, 'UFRO');
  assert.equal(areaLabel, 'Salud');
  assert.equal(weights.matematica, 25);
});

When('revisa la ficha de una carrera inexistente', async function (this: VocaPathWorld) {
  await this.call('get', `/careers/${UNKNOWN_ID}`);
});

// UC09 Explorar universidades

When('consulta el listado de universidades', async function (this: VocaPathWorld) {
  await this.call('get', '/universities');
});

Then('las universidades vienen ordenadas por nombre', function (this: VocaPathWorld) {
  const listed = (this.response.body as { name: string }[]).map((u) => u.name);
  assert.deepEqual(listed, ['UCT', 'UFRO', 'UMayor']);
});

When('filtra las carreras por la universidad {string}', async function (this: VocaPathWorld, name: string) {
  await this.call('get', `/careers?universityId=${await universityId(this, name)}`);
});

Then('todas las carreras del listado pertenecen a {string}', function (this: VocaPathWorld, university: string) {
  assert.ok(careersOf(this).length > 0);
  assert.ok(careersOf(this).every((c) => c.universityName === university));
});

When('busca {string} entre las carreras de {string}', async function (this: VocaPathWorld, term: string, university: string) {
  await this.call('get', `/careers?universityId=${await universityId(this, university)}&search=${term}`);
});

When('consulta una universidad inexistente', async function (this: VocaPathWorld) {
  await this.call('get', `/universities/${UNKNOWN_ID}`);
});

// UC07 Consultar fechas PAES

Given('hay fechas PAES publicadas', async function () {
  await withDb(async (db) => {
    await addPaesDate(db, 'Resultados', 60, 'Programado');
    await addPaesDate(db, 'Inscripción', -30, 'Finalizado');
    await addPaesDate(db, 'Rendición', 5, 'Próximo');
  });
});

Given('no hay fechas PAES publicadas', async function (this: VocaPathWorld) {
  const response = await this.call('get', '/paes-dates');
  assert.deepEqual(response.body, []);
});

// El estado guardado es deliberadamente antiguo: la API debe recalcularlo.
Given('existe una fecha PAES que terminó ayer', async function () {
  await withDb((db) => addPaesDate(db, 'Fecha consultada', -2, 'Próximo'));
});

Given('existe una fecha PAES que comienza en {int} días', async function (days: number) {
  await withDb((db) => addPaesDate(db, 'Fecha consultada', days, 'Finalizado'));
});

When('consulta las fechas PAES', async function (this: VocaPathWorld) {
  await this.call('get', '/paes-dates');
});

Then('las fechas vienen ordenadas por fecha de inicio', function (this: VocaPathWorld) {
  const titles = (this.response.body as { title: string }[]).map((d) => d.title);
  assert.deepEqual(titles, ['Inscripción', 'Rendición', 'Resultados']);
});

Then('el estado de esa fecha es {string}', function (this: VocaPathWorld, status: string) {
  assert.equal(this.response.body[0].status, status);
});

Then('el listado de fechas está vacío', function (this: VocaPathWorld) {
  assert.deepEqual(this.response.body, []);
});

When('un visitante sin sesión consulta las fechas PAES', async function (this: VocaPathWorld) {
  await this.callRaw('get', '/paes-dates');
});
