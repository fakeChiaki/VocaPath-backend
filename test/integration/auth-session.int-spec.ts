import type { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { refreshTokens, users } from '../../src/database/schema/index.js';
import { closeTestApp, createTestApp } from '../support/app.js';
import { resetDatabase } from '../support/db.js';
import { openTestDb, type TestDb } from '../support/factories.js';
import { registerAndLogin } from '../support/session.js';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const tokenOf = (cookie: string) => cookie.split('=')[1];
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Integración 1: AuthController -> AuthService -> UsersService -> PostgreSQL (users y refresh_tokens).
 */
describe('INT-1 Autenticación y sesiones persistidas', () => {
  let app: INestApplication;
  let testDb: ReturnType<typeof openTestDb>;
  let db: TestDb;

  beforeAll(async () => {
    app = await createTestApp();
    testDb = openTestDb();
    db = testDb.db;
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await testDb.close();
    await closeTestApp(app);
  });

  it('IT-01 registro e inicio de sesión guardan el usuario con hash y un refresh token hasheado', async () => {
    const session = await registerAndLogin(app, 'Ana.Perez@VocaPath.cl ', 'Clave-segura-1');

    const [user] = await db.select().from(users).where(eq(users.id, session.userId));
    expect(user.email).toBe('ana.perez@vocapath.cl');
    expect(user.passwordHash).toMatch(/^\$2[aby]\$10\$/);
    expect(user.passwordHash).not.toContain('Clave-segura-1');

    const tokens = await db.select().from(refreshTokens).where(eq(refreshTokens.userId, session.userId));
    expect(tokens).toHaveLength(1);
    expect(tokens[0].tokenHash).toBe(sha256(tokenOf(session.refreshCookie)));
    expect(tokens[0].tokenHash).not.toBe(tokenOf(session.refreshCookie));
    expect(tokens[0].revokedAt).toBeNull();
    const daysToExpire = (tokens[0].expiresAt.getTime() - Date.now()) / DAY_MS;
    expect(daysToExpire).toBeGreaterThan(6.9);
    expect(daysToExpire).toBeLessThanOrEqual(7);
  });

  it('IT-02 registrar un correo ya existente responde 409 y no crea un segundo usuario', async () => {
    await registerAndLogin(app, 'ana@vocapath.cl');

    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Otra Ana', email: '  ANA@vocapath.cl', password: 'Otra-clave-2', confirmPassword: 'Otra-clave-2' })
      .expect(409);

    expect(response.body.message).toBe('Ya existe una cuenta con ese correo');
    const rows = await db.select().from(users);
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe('Estudiante de prueba');
  });

  it('IT-03 al renovar la sesión se revoca el refresh token anterior y reutilizarlo responde 401', async () => {
    const session = await registerAndLogin(app);
    await request(app.getHttpServer()).post('/auth/refresh').set('Cookie', session.refreshCookie).expect(200);

    const replay = await request(app.getHttpServer()).post('/auth/refresh').set('Cookie', session.refreshCookie).expect(401);

    expect(replay.body.message).toBe('Sesión inválida o expirada');
    expect(replay.headers['set-cookie']).toBeUndefined();
    const tokens = await db.select().from(refreshTokens).where(eq(refreshTokens.userId, session.userId));
    expect(tokens).toHaveLength(2);
    expect(tokens.filter((t) => t.revokedAt === null)).toHaveLength(1);
    const original = tokens.find((t) => t.tokenHash === sha256(tokenOf(session.refreshCookie)))!;
    expect(original.revokedAt).toBeInstanceOf(Date);
  });
});
