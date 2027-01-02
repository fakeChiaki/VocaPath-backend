import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { authorized, registerAndLogin } from '../support/api.js';
import { closeTestApp, createTestApp } from '../support/app.js';
import { resetDatabase } from '../support/db.js';
import { addPaesDate, openTestDb, seedCatalog } from '../support/factories.js';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

describe('Exploración: fechas PAES, carreras y universidades (UC07, UC08, UC09)', () => {
  let app: INestApplication;
  let testDb: ReturnType<typeof openTestDb>;
  let token: string;
  const api = () => authorized(app, token);
  const names = (items: { name: string }[]) => items.map((i) => i.name);

  beforeAll(async () => {
    app = await createTestApp();
    testDb = openTestDb();
  });

  afterAll(async () => {
    await testDb.close();
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase();
    await seedCatalog(testDb.db);
    token = (await registerAndLogin(app)).token;
  });

  it('UC07 las fechas salen de la base ordenadas y con el estado recalculado', async () => {
    await addPaesDate(testDb.db, 'Resultados', 90, 'Finalizado');
    await addPaesDate(testDb.db, 'Inscripción', -10, 'Próximo');
    await addPaesDate(testDb.db, 'Rendición', 10, 'Programado');

    const { body } = await api().get('/paes-dates').expect(200);

    expect(body.map((d: { title: string; status: string }) => [d.title, d.status])).toEqual([
      ['Inscripción', 'Finalizado'],
      ['Rendición', 'Próximo'],
      ['Resultados', 'Programado'],
    ]);
  });

  it('UC08 busca por nombre y entrega la ficha con universidad y área', async () => {
    const found = (await api().get('/careers?search=inge').expect(200)).body as { id: string; name: string }[];
    expect(names(found).sort()).toEqual(['Ingeniería Civil Informática', 'Ingeniería Comercial']);

    const detail = await api().get(`/careers/${found[0]!.id}`).expect(200);
    expect(detail.body).toMatchObject({ universityName: expect.any(String), areaLabel: expect.any(String) });

    await api().get(`/careers/${UNKNOWN_ID}`).expect(404);
    await api().get('/careers/no-es-uuid').expect(400);
  });

  it('UC09 lista las universidades y filtra sus carreras', async () => {
    const universities = (await api().get('/universities').expect(200)).body as { id: string; name: string }[];
    expect(names(universities)).toEqual(['UCT', 'UFRO', 'UMayor']);
    const ufro = universities.find((u) => u.name === 'UFRO')!;

    await api().get(`/universities/${ufro.id}`).expect(200).expect((r) => expect(r.body.city).toBe('Temuco'));
    const careers = (await api().get(`/careers?universityId=${ufro.id}`).expect(200)).body as { name: string }[];
    expect(names(careers).sort()).toEqual(['Ingeniería Civil Informática', 'Medicina']);

    await api().get(`/universities/${UNKNOWN_ID}`).expect(404);
    await api().get('/universities/no-es-uuid').expect(400);
  });

  it.each(['/paes-dates', '/careers', '/universities'])('%s exige sesión', async (path) => {
    await request(app.getHttpServer()).get(path).expect(401);
  });
});
