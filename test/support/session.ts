import type { INestApplication } from '@nestjs/common';
import request from 'supertest';

export interface TestSession {
  userId: string;
  accessToken: string;
  refreshCookie: string;
}

/** Registra un estudiante y abre su sesión a través de la API real (POST /auth/register y /auth/login). */
export async function registerAndLogin(
  app: INestApplication,
  email = 'estudiante@vocapath.cl',
  password = 'Clave-segura-1',
): Promise<TestSession> {
  const server = app.getHttpServer();
  const registered = await request(server)
    .post('/auth/register')
    .send({ name: 'Estudiante de prueba', email, password, confirmPassword: password })
    .expect(201);
  const login = await request(server).post('/auth/login').send({ email, password }).expect(200);
  return {
    userId: registered.body.id,
    accessToken: login.body.accessToken,
    refreshCookie: refreshCookieOf(login.headers['set-cookie']),
  };
}

export function refreshCookieOf(setCookie: string | string[] | undefined): string {
  const cookies = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const cookie = cookies.find((c) => c.startsWith('refresh_token='));
  if (!cookie) throw new Error('La respuesta no trae la cookie refresh_token');
  return cookie.split(';')[0];
}
