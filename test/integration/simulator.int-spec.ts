import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { userScores } from '../../src/database/schema/index.js';
import { closeTestApp, createTestApp } from '../support/app.js';
import { resetDatabase } from '../support/db.js';
import { openTestDb, seedCatalog, type TestDb } from '../support/factories.js';
import { registerAndLogin, type TestSession } from '../support/session.js';

type Careers = Awaited<ReturnType<typeof seedCatalog>>['careers'];

/**
 * Integración 3: SimulatorController -> SimulatorService -> CareersService + ScoresService -> PostgreSQL
 * (careers, universities y user_scores leídos en una misma simulación).
 */
describe('INT-3 Simulador de postulación con carreras y puntajes reales', () => {
  let app: INestApplication;
  let testDb: ReturnType<typeof openTestDb>;
  let db: TestDb;
  let careers: Careers;
  let session: TestSession;

  const api = () => request(app.getHttpServer());

  async function setScores(token: string, scores: Record<string, number>) {
    for (const [factor, value] of Object.entries(scores)) {
      await api().put(`/scores/${factor}`).set('Authorization', `Bearer ${token}`).send({ value }).expect(200);
    }
  }

  beforeAll(async () => {
    app = await createTestApp();
    testDb = openTestDb();
    db = testDb.db;
  });

  beforeEach(async () => {
    await resetDatabase();
    ({ careers } = await seedCatalog(db));
    session = await registerAndLogin(app);
  });

  afterAll(async () => {
    await testDb.close();
    await closeTestApp(app);
  });

  it('IT-06 simula con los puntajes guardados y los ponderados de la carrera', async () => {
    // Ingeniería Civil Informática UFRO: NEM 20, Ranking 20, Lectora 25, Matemática 35; corte 705,4
    await setScores(session.accessToken, { nem: 700, ranking: 720, lectora: 650, matematica: 760 });

    const response = await api()
      .get(`/simulator/${careers['Ingeniería Civil Informática'].id}`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .expect(200);

    // 700*0,20 + 720*0,20 + 650*0,25 + 760*0,35 = 140 + 144 + 162,5 + 266 = 712,5
    expect(response.body.status).toBe('success');
    expect(response.body.weightedScore).toBeCloseTo(712.5, 1);
    expect(response.body.career).toMatchObject({ universityName: 'UFRO', cutoffScore: 705.4 });
    expect(response.body.breakdown).toHaveLength(4);
  });

  it('IT-07 una carrera que no existe responde 404 sin modificar los puntajes', async () => {
    await setScores(session.accessToken, { nem: 700, ranking: 720, lectora: 650, matematica: 760 });

    const response = await api()
      .get('/simulator/7a1b2c3d-0000-4000-8000-000000000000')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .expect(404);

    expect(response.body.message).toBe('Carrera no encontrada');
    const scores = await db.select().from(userScores);
    expect(scores.map((s) => [s.factor, s.value]).sort()).toEqual([
      ['lectora', 650],
      ['matematica', 760],
      ['nem', 700],
      ['ranking', 720],
    ]);
  });
});
