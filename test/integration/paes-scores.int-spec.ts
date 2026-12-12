import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { paesAttemptAnswers, paesAttempts, userScores } from '../../src/database/schema/index.js';
import { closeTestApp, createTestApp } from '../support/app.js';
import { resetDatabase } from '../support/db.js';
import { openTestDb, seedCatalog, type TestDb } from '../support/factories.js';
import { registerAndLogin, type TestSession } from '../support/session.js';

/**
 * Integración 2: PaesTestsController -> PaesTestsService -> ScoresService -> PostgreSQL
 * (paes_questions, paes_attempts, paes_attempt_answers y user_scores en una misma operación).
 */
describe('INT-2 Prueba tipo PAES y registro automático del puntaje', () => {
  let app: INestApplication;
  let testDb: ReturnType<typeof openTestDb>;
  let db: TestDb;
  let session: TestSession;

  const api = () => request(app.getHttpServer());
  const auth = () => `Bearer ${session.accessToken}`;

  /** Pide el banco de Comprensión Lectora y responde bien las primeras `correct` preguntas (la correcta es la 0). */
  async function answerLectora(correct: number) {
    const questions = await api().get('/paes-tests/questions?subject=lectora').set('Authorization', auth()).expect(200);
    return (questions.body as { id: string }[]).map((q, index) => ({ questionId: q.id, selectedIndex: index < correct ? 0 : 1 }));
  }

  beforeAll(async () => {
    app = await createTestApp();
    testDb = openTestDb();
    db = testDb.db;
  });

  beforeEach(async () => {
    await resetDatabase();
    await seedCatalog(db);
    session = await registerAndLogin(app);
  });

  afterAll(async () => {
    await testDb.close();
    await closeTestApp(app);
  });

  it('IT-04 rendir una prueba guarda el intento, sus respuestas y el puntaje de la materia', async () => {
    const answers = await answerLectora(3);

    const response = await api()
      .post('/paes-tests/attempts')
      .set('Authorization', auth())
      .send({ subject: 'lectora', answers })
      .expect(201);

    // 450 + (3/4) * 550 = 862,5 -> 863
    expect(response.body).toMatchObject({ score: 863, correctCount: 3, totalCount: 4 });

    const attempts = await db.select().from(paesAttempts).where(eq(paesAttempts.userId, session.userId));
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({ id: response.body.attemptId, subject: 'lectora', mencion: 'ninguna', score: 863 });

    const saved = await db.select().from(paesAttemptAnswers).where(eq(paesAttemptAnswers.attemptId, attempts[0].id));
    expect(saved).toHaveLength(4);

    const scores = await db.select().from(userScores).where(eq(userScores.userId, session.userId));
    expect(scores).toHaveLength(1);
    expect(scores[0]).toMatchObject({ factor: 'lectora', value: 863, source: 'paes_attempt', attemptId: attempts[0].id });
  });

  it('IT-05 una materia sin banco de preguntas responde 404 y no toca la base de datos', async () => {
    await api().put('/scores/ciencias').set('Authorization', auth()).send({ value: 700 }).expect(200);

    const response = await api()
      .post('/paes-tests/attempts')
      .set('Authorization', auth())
      .send({ subject: 'ciencias', mencion: 'fisica', answers: [{ questionId: '00000000-0000-4000-8000-000000000000', selectedIndex: 0 }] })
      .expect(404);

    expect(response.body.message).toBe('No hay preguntas registradas para esa materia');
    expect(await db.select().from(paesAttempts)).toHaveLength(0);
    expect(await db.select().from(paesAttemptAnswers)).toHaveLength(0);
    const scores = await db.select().from(userScores).where(eq(userScores.userId, session.userId));
    expect(scores).toEqual([expect.objectContaining({ factor: 'ciencias', value: 700, source: 'manual', attemptId: null })]);
  });
});
