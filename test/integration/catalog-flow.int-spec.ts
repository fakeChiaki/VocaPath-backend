import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { paesAttempts } from '../../src/database/schema/index.js';
import { authorized, registerAndLogin } from '../support/api.js';
import { closeTestApp, createTestApp } from '../support/app.js';
import { resetDatabase } from '../support/db.js';
import { openTestDb, seedCatalog } from '../support/factories.js';

describe('Flujo de puntajes, prueba PAES, simulador y favoritas (UC05, UC06, UC10, UC11, UC12)', () => {
  let app: INestApplication;
  let careers: Awaited<ReturnType<typeof seedCatalog>>['careers'];
  let session: Awaited<ReturnType<typeof registerAndLogin>>;
  const api = () => authorized(app, session.token);

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase();
    const { db, close } = openTestDb();
    careers = (await seedCatalog(db)).careers;
    await close();
    session = await registerAndLogin(app);
  });

  const setScores = async (value: number, factors = ['nem', 'ranking', 'lectora', 'matematica', 'ciencias']) => {
    for (const factor of factors) await api().put(`/scores/${factor}`).send({ value }).expect(200);
  };

  it('el simulador usa los puntajes guardados y el desglose suma el puntaje ponderado', async () => {
    await setScores(950);

    const { body } = await api().get(`/simulator/${careers.Medicina!.id}`).expect(200);

    expect(body.status).toBe('success');
    expect(body.weightedScore).toBe(950);
    const sum = body.breakdown.reduce((acc: number, row: { contribution: number }) => acc + row.contribution, 0);
    expect(Math.round(sum * 100) / 100).toBe(body.weightedScore);
    expect(body.breakdown.map((r: { factor: string }) => r.factor)).toEqual(['nem', 'ranking', 'lectora', 'matematica', 'ciencias']);
  });

  it('el simulador distingue puntaje insuficiente, puntajes faltantes y carrera sin corte', async () => {
    await api().get(`/simulator/${careers.Medicina!.id}`).expect(200).expect((r) => expect(r.body.status).toBe('missing_scores'));

    await setScores(700);
    await api().get(`/simulator/${careers.Medicina!.id}`).expect((r) => expect(r.body.status).toBe('not_enough'));
    await api().get(`/simulator/${careers.Agronomía!.id}`).expect((r) => expect(r.body.status).toBe('cutoff_unavailable'));
  });

  it('con Historia o Ciencias basta uno de los dos puntajes y se usa el mayor', async () => {
    await setScores(1000, ['nem', 'ranking', 'lectora', 'matematica']);
    await api().put('/scores/ciencias').send({ value: 800 }).expect(200);

    const { body } = await api().get(`/simulator/${careers['Ingeniería Comercial']!.id}`).expect(200);

    expect(body.weightedScore).toBe(980);
    expect(body.breakdown.at(-1)).toMatchObject({ factor: 'historiaOCiencias', score: 800 });
  });

  it('rendir la prueba PAES guarda el puntaje y un puntaje manual posterior borra ese intento', async () => {
    const questions = (await api().get('/paes-tests/questions?subject=lectora').expect(200)).body as { id: string }[];
    const answers = questions.map((q, i) => ({ questionId: q.id, selectedIndex: i === 0 ? 0 : 1 }));

    const attempt = await api().post('/paes-tests/attempts').send({ subject: 'lectora', answers }).expect(201);
    expect(attempt.body.score).toBe(588);
    const scores = (await api().get('/scores').expect(200)).body as { factor: string; value: number; source: string }[];
    expect(scores.find((s) => s.factor === 'lectora')).toMatchObject({ value: 588, source: 'paes_attempt' });

    await api().put('/scores/lectora').send({ value: 700 }).expect(200);

    const { db, close } = openTestDb();
    const remaining = await db.select().from(paesAttempts).where(eq(paesAttempts.userId, session.userId));
    await close();
    expect(remaining).toHaveLength(0);
    await api().get('/paes-tests/attempts/lectora').expect(404);
  });

  it('retomar la prueba reemplaza el intento anterior y la revisión muestra el último', async () => {
    const questions = (await api().get('/paes-tests/questions?subject=lectora').expect(200)).body as { id: string }[];
    const submit = (selected: number) =>
      api().post('/paes-tests/attempts').send({ subject: 'lectora', answers: questions.map((q) => ({ questionId: q.id, selectedIndex: selected })) });

    await submit(1).expect(201);
    await submit(0).expect(201);

    const review = await api().get('/paes-tests/attempts/lectora').expect(200);
    expect(review.body.score).toBe(1000);
    const { db, close } = openTestDb();
    expect(await db.select().from(paesAttempts).where(eq(paesAttempts.userId, session.userId))).toHaveLength(1);
    await close();
  });

  it('las favoritas son idempotentes, se listan completas y se pueden quitar', async () => {
    const id = careers.Medicina!.id;

    await api().post(`/favorites/${id}`).expect(201);
    await api().post(`/favorites/${id}`).expect(201);
    const listed = await api().get('/favorites').expect(200);
    expect(listed.body.map((c: { name: string }) => c.name)).toEqual(['Medicina']);

    await api().delete(`/favorites/${id}`).expect(204);
    expect((await api().get('/favorites').expect(200)).body).toEqual([]);
    await api().post('/favorites/00000000-0000-4000-8000-000000000000').expect(404);
  });

  it('cada estudiante ve solo sus propios puntajes y favoritas', async () => {
    await api().put('/scores/nem').send({ value: 900 }).expect(200);
    await api().post(`/favorites/${careers.Medicina!.id}`).expect(201);

    const other = authorized(app, (await registerAndLogin(app)).token);

    expect((await other.get('/scores').expect(200)).body).toEqual([]);
    expect((await other.get('/favorites').expect(200)).body).toEqual([]);
  });

  it('el comparador entrega las dos carreras pedidas, en ese orden, y valida la cantidad', async () => {
    const ids = [careers['Ingeniería Comercial']!.id, careers.Medicina!.id];

    const { body } = await api().get(`/careers/compare?ids=${ids.join(',')}`).expect(200);

    expect(body.map((c: { id: string }) => c.id)).toEqual(ids);
    await api().get(`/careers/compare?ids=${ids[0]}`).expect(400);
    await api().get(`/careers/compare?ids=${ids[0]},${ids[0]}`).expect(400);
  });
});
