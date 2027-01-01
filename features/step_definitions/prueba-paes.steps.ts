import assert from 'node:assert/strict';
import { and, eq } from 'drizzle-orm';
import { Given, Then, When } from '@cucumber/cucumber';
import { paesAttempts } from '../../src/database/schema/index.js';
import { openTestDb } from '../../test/support/factories.js';
import type { VocaPathWorld } from '../support/world.js';

interface Question {
  id: string;
}

async function questionsOf(world: VocaPathWorld, subject: string): Promise<Question[]> {
  const response = await world.call('get', `/paes-tests/questions?subject=${subject}`);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body;
}

/** La opción 0 es la correcta en el banco de pruebas; cualquier otra es incorrecta. */
async function submit(world: VocaPathWorld, subject: string, correct: number) {
  const questions = await questionsOf(world, subject);
  const answers = questions.map((q, i) => ({ questionId: q.id, selectedIndex: i < correct ? 0 : 1 }));
  return world.call('post', '/paes-tests/attempts', { subject, answers });
}

const expectedScore = (correct: number, total: number) => Math.round(450 + (correct / total) * 550);

When(
  'solicita el banco de preguntas de la materia {string} sin indicar mención',
  async function (this: VocaPathWorld, subject: string) {
    await this.call('get', `/paes-tests/questions?subject=${subject}`);
  },
);

Given('el banco de preguntas de {string} tiene {int} preguntas', async function (this: VocaPathWorld, subject: string, total: number) {
  assert.equal((await questionsOf(this, subject)).length, total);
  this.memory.set('subject', subject);
});

When(
  'el estudiante responde correctamente {int} de las {int} preguntas',
  function (this: VocaPathWorld, correct: number, total: number) {
    this.memory.set('correct', correct);
    this.memory.set('total', total);
  },
);

When('envía sus respuestas', async function (this: VocaPathWorld) {
  await submit(this, this.memory.get('subject') as string, this.memory.get('correct') as number);
});

Then('el puntaje calculado es {int}', function (this: VocaPathWorld, score: number) {
  assert.equal(this.response.body.score, score);
});

Given(
  'que el estudiante ya rindió la prueba de {string} con puntaje {int}',
  async function (this: VocaPathWorld, subject: string, score: number) {
    if (!this.accessToken) await login(this);
    const total = (await questionsOf(this, subject)).length;
    const correct = Array.from({ length: total + 1 }, (_, k) => k).find((k) => expectedScore(k, total) === score);
    assert.notEqual(correct, undefined, `Ningún número de respuestas correctas da ${score}`);
    const response = await submit(this, subject, correct!);
    assert.equal(response.status, 201);
  },
);

When(
  'el estudiante vuelve a rendir la prueba de {string} respondiendo todo correctamente',
  async function (this: VocaPathWorld, subject: string) {
    const total = (await questionsOf(this, subject)).length;
    await submit(this, subject, total);
  },
);

Then('ya no existe un intento de {string} para ese estudiante', async function (this: VocaPathWorld, subject: string) {
  const response = await this.call('get', `/paes-tests/attempts/${subject}`);
  assert.equal(response.status, 404);
});

Then(
  'solo existe un intento de {string} para ese estudiante en la base de datos',
  async function (this: VocaPathWorld, subject: string) {
    const { db, close } = openTestDb();
    try {
      const rows = await db
        .select()
        .from(paesAttempts)
        .where(and(eq(paesAttempts.userId, this.userId!), eq(paesAttempts.subject, subject as 'lectora')));
      assert.equal(rows.length, 1);
    } finally {
      await close();
    }
  },
);

async function login(world: VocaPathWorld) {
  const email = `estudiante-${Date.now()}@test.com`;
  assert.equal((await world.register('Estudiante', email, 'password123')).status, 201);
  assert.equal((await world.login(email, 'password123')).status, 200);
}

When(
  'el estudiante envía la prueba de {string} eligiendo una alternativa que no existe',
  async function (this: VocaPathWorld, subject: string) {
    const questions = await questionsOf(this, subject);
    const answers = questions.map((q) => ({ questionId: q.id, selectedIndex: 4 }));
    await this.call('post', '/paes-tests/attempts', { subject, answers });
  },
);
