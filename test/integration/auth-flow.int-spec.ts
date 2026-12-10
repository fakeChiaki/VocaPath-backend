import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { refreshTokens, users } from '../../src/database/schema/index.js';
import { PASSWORD, authorized, refreshCookieOf, registerAndLogin } from '../support/api.js';
import { closeTestApp, createTestApp } from '../support/app.js';
import { resetDatabase } from '../support/db.js';
import { openTestDb } from '../support/factories.js';

describe('Flujo de autenticación (UC01, UC02, UC03): controlador, servicios, guard y base de datos', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  it('registra, inicia sesión y consulta el perfil con el access token', async () => {
    const { token, email } = await registerAndLogin(app, 'ana@test.com');

    const me = await authorized(app, token).get('/auth/me').expect(200);

    expect(me.body).toMatchObject({ email, name: 'Usuario' });
    expect(me.body).not.toHaveProperty('passwordHash');
  });

  it('guarda la contraseña hasheada y el correo normalizado en la base de datos', async () => {
    await http().post('/auth/register').send({ name: 'Ana', email: '  ANA@Test.com ', password: PASSWORD, confirmPassword: PASSWORD }).expect(201);

    const { db, close } = openTestDb();
    const [stored] = await db.select().from(users);
    await close();

    expect(stored!.email).toBe('ana@test.com');
    expect(stored!.passwordHash).not.toBe(PASSWORD);
    expect(stored!.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it('rechaza el mismo correo con otra capitalización y ante registros simultáneos', async () => {
    await http().post('/auth/register').send({ name: 'Ana', email: 'ana@test.com', password: PASSWORD, confirmPassword: PASSWORD }).expect(201);
    await http().post('/auth/register').send({ name: 'Otra', email: 'ANA@test.com', password: PASSWORD, confirmPassword: PASSWORD }).expect(409);

    const racing = await Promise.all(
      [1, 2, 3, 4].map(() =>
        http().post('/auth/register').send({ name: 'Luis', email: 'luis@test.com', password: PASSWORD, confirmPassword: PASSWORD }),
      ),
    );

    expect(racing.filter((r) => r.status === 201)).toHaveLength(1);
    expect(racing.filter((r) => r.status === 409)).toHaveLength(3);
  });

  it('renueva la sesión rotando el refresh token: el anterior deja de servir', async () => {
    const { cookie } = await registerAndLogin(app);

    const renewed = await http().post('/auth/refresh').set('Cookie', cookie).expect(200);
    const newCookie = refreshCookieOf(renewed);

    expect(renewed.body.accessToken).toEqual(expect.any(String));
    expect(newCookie).not.toBe(cookie);
    await http().post('/auth/refresh').set('Cookie', cookie).expect(401);
    await http().post('/auth/refresh').set('Cookie', newCookie).expect(200);
  });

  it('ante renovaciones simultáneas con la misma cookie solo una prospera', async () => {
    const { cookie } = await registerAndLogin(app);

    const racing = await Promise.all([1, 2, 3, 4].map(() => http().post('/auth/refresh').set('Cookie', cookie)));

    expect(racing.filter((r) => r.status === 200)).toHaveLength(1);
    expect(racing.filter((r) => r.status === 401)).toHaveLength(3);
  });

  it('cerrar sesión revoca el refresh token en la base de datos, incluso con el access token vencido', async () => {
    const { cookie, userId } = await registerAndLogin(app);

    await http().post('/auth/logout').set('Cookie', cookie).set('Authorization', 'Bearer vencido.o.invalido').expect(204);

    await http().post('/auth/refresh').set('Cookie', cookie).expect(401);
    const { db, close } = openTestDb();
    const stored = await db.select().from(refreshTokens).where(eq(refreshTokens.userId, userId));
    await close();
    expect(stored.length).toBeGreaterThan(0);
    expect(stored.every((t) => t.revokedAt !== null)).toBe(true);
  });

  it('las rutas protegidas exigen un access token válido', async () => {
    const responses = await Promise.all([
      http().get('/careers'),
      http().get('/auth/me'),
      http().get('/scores').set('Authorization', 'Bearer abc.def.ghi'),
    ]);

    expect(responses.map((r) => r.status)).toEqual([401, 401, 401]);
  });
});
