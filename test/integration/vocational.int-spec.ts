import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { vocationalAttemptAnswers } from '../../src/database/schema/index.js';
import { authorized, registerAndLogin } from '../support/api.js';
import { closeTestApp, createTestApp } from '../support/app.js';
import { resetDatabase } from '../support/db.js';
import { openTestDb, seedCatalog } from '../support/factories.js';

interface Question {
  id: string;
  options: { id: string }[];
}

describe('Test vocacional (UC04)', () => {
  let app: INestApplication;
  let testDb: ReturnType<typeof openTestDb>;
  let token: string;
  const api = () => authorized(app, token);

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

  /** Responde todas las preguntas con la opción `index` (0 ingeniería, 1 salud, 2 derecho). */
  async function answers(index: number) {
    const questions = (await api().get('/vocational-tests/questions').expect(200)).body as Question[];
    return questions.map((q) => ({ questionId: q.id, optionId: q.options[index]!.id }));
  }

  it('guarda el intento con sus respuestas y recomienda las carreras del área', async () => {
    const { body } = await api().post('/vocational-tests/attempts').send({ answers: await answers(1) }).expect(201);

    expect(body.affinity).toEqual({ salud: 5 });
    expect(body.recommendedCareers.map((c: { name: string }) => c.name)).toEqual(['Medicina']);
    expect(await testDb.db.select().from(vocationalAttemptAnswers)).toHaveLength(5);

    const history = (await api().get('/vocational-tests/attempts').expect(200)).body;
    expect(history).toEqual([expect.objectContaining({ attemptId: body.attemptId, topAreas: ['salud'] })]);
  });

  it('rechaza respuestas incompletas o mal formadas sin guardar nada', async () => {
    const complete = await answers(0);

    await api().post('/vocational-tests/attempts').send({ answers: complete.slice(1) }).expect(400);
    await api().post('/vocational-tests/attempts').send({ answers: [] }).expect(400);
    await api().post('/vocational-tests/attempts').send({ answers: [{ questionId: 'x', optionId: 'y' }] }).expect(400);

    expect((await api().get('/vocational-tests/attempts').expect(200)).body).toEqual([]);
  });

  it('cada estudiante ve solo su historial', async () => {
    await api().post('/vocational-tests/attempts').send({ answers: await answers(2) }).expect(201);

    const other = authorized(app, (await registerAndLogin(app)).token);

    expect((await other.get('/vocational-tests/attempts').expect(200)).body).toEqual([]);
  });
});
