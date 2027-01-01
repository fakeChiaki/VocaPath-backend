import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestApp, createTestApp } from '../support/app.js';
import { resetDatabase } from '../support/db.js';

const TOO_MANY = 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.';

describe('Límite de intentos en autenticación (RNF06)', () => {
  let app: INestApplication;
  const previousLimit = process.env.AUTH_RATE_LIMIT;

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT = '3';
    app = await createTestApp();
    await resetDatabase();
  });

  afterAll(async () => {
    await closeTestApp(app);
    if (previousLimit === undefined) delete process.env.AUTH_RATE_LIMIT;
    else process.env.AUTH_RATE_LIMIT = previousLimit;
  });

  const post = (path: string, body: object = {}) => request(app.getHttpServer()).post(path).send(body);

  it('el cuarto inicio de sesión en un minuto se rechaza con 429', async () => {
    const credentials = { email: 'nadie@test.com', password: 'password123' };
    for (let i = 0; i < 3; i++) await post('/auth/login', credentials).expect(401);

    const blocked = await post('/auth/login', credentials).expect(429);

    expect(blocked.body.message).toBe(TOO_MANY);
  });

  it('el cuarto registro en un minuto se rechaza con 429', async () => {
    const account = (n: number) => ({ name: 'Usuario', email: `limite${n}@test.com`, password: 'password123', confirmPassword: 'password123' });
    for (let i = 0; i < 3; i++) await post('/auth/register', account(i)).expect(201);

    await post('/auth/register', account(3)).expect(429);
  });

  it('renovar la sesión no está limitado', async () => {
    for (let i = 0; i < 5; i++) await post('/auth/refresh').expect(401);
  });
});
