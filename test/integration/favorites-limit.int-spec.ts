import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { authorized, registerAndLogin } from '../support/api.js';
import { closeTestApp, createTestApp } from '../support/app.js';
import { resetDatabase } from '../support/db.js';
import { addCareers, openTestDb, seedCatalog } from '../support/factories.js';

describe('Límite de favoritas con peticiones simultáneas (UC11)', () => {
  let app: INestApplication;
  let careers: Awaited<ReturnType<typeof addCareers>>;
  let token: string;

  beforeAll(async () => {
    app = await createTestApp();
    // Un solo servidor escuchando: las peticiones en paralelo no deben abrir y cerrar el suyo.
    await app.listen(0);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase();
    const { db, close } = openTestDb();
    await seedCatalog(db);
    careers = await addCareers(db, 14);
    await close();
    token = (await registerAndLogin(app)).token;
  });

  it('cinco altas a la vez con 9 favoritas dejan exactamente 10', async () => {
    const api = authorized(app, token);
    for (const career of careers.slice(0, 9)) await api.post(`/favorites/${career.id}`).expect(201);

    // Abre antes las conexiones del pool; si no, la primera alta termina mientras las demás aún conectan.
    await Promise.all(Array.from({ length: 10 }, () => api.get('/favorites').expect(200)));

    const responses = await Promise.all(careers.slice(9).map((career) => api.post(`/favorites/${career.id}`)));

    expect(responses.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect((await api.get('/favorites').expect(200)).body).toHaveLength(10);
  });
});
