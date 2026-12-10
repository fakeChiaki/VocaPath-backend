import type { INestApplication } from '@nestjs/common';
import request from 'supertest';

export const PASSWORD = 'password123';

let sequence = 0;

export function refreshCookieOf(response: request.Response): string {
  const cookies = (response.headers['set-cookie'] ?? []) as unknown as string[];
  const cookie = cookies.find((c) => c.startsWith('refresh_token='));
  if (!cookie) throw new Error('La respuesta no incluye la cookie refresh_token');
  return cookie.split(';')[0]!;
}

/** Registra una cuenta nueva e inicia sesión: devuelve el access token, la cookie de renovación y el correo. */
export async function registerAndLogin(app: INestApplication, email = `usuario${++sequence}@test.com`) {
  const http = request(app.getHttpServer());
  const registered = await http.post('/auth/register').send({ name: 'Usuario', email, password: PASSWORD, confirmPassword: PASSWORD });
  const login = await request(app.getHttpServer()).post('/auth/login').send({ email, password: PASSWORD });
  return {
    email,
    userId: registered.body.id as string,
    token: login.body.accessToken as string,
    cookie: refreshCookieOf(login),
  };
}

export const authorized = (app: INestApplication, token: string) => ({
  get: (path: string) => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`),
  post: (path: string) => request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${token}`),
  put: (path: string) => request(app.getHttpServer()).put(path).set('Authorization', `Bearer ${token}`),
  delete: (path: string) => request(app.getHttpServer()).delete(path).set('Authorization', `Bearer ${token}`),
});
