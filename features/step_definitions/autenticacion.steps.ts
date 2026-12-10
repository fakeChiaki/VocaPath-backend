import assert from 'node:assert/strict';
import { Given, Then, When } from '@cucumber/cucumber';
import { refreshCookieOf, type VocaPathWorld } from '../support/world.js';

Given('que no existe una cuenta con correo {string}', async function (this: VocaPathWorld, email: string) {
  const attempt = await this.login(email, 'cualquiera123');
  assert.equal(attempt.status, 401);
});

Given(
  'que existe una cuenta registrada con correo {string} y contraseña {string}',
  async function (this: VocaPathWorld, email: string, password: string) {
    const response = await this.register('Estudiante', email, password);
    assert.equal(response.status, 201);
  },
);

When(
  'el visitante se registra con nombre {string}, correo {string} y contraseña {string}',
  async function (this: VocaPathWorld, name: string, email: string, password: string) {
    await this.register(name, email, password);
  },
);

When(
  'el visitante intenta registrarse con contraseña {string} y confirmación {string}',
  async function (this: VocaPathWorld, password: string, confirmPassword: string) {
    await this.call('post', '/auth/register', { name: 'Ana Pérez', email: 'ana@test.com', password, confirmPassword });
  },
);

Then('la respuesta no incluye la contraseña', function (this: VocaPathWorld) {
  assert.doesNotMatch(JSON.stringify(this.response.body), /password/i);
});

Then(
  'el estudiante puede iniciar sesión con correo {string} y contraseña {string}',
  async function (this: VocaPathWorld, email: string, password: string) {
    const response = await this.login(email, password);
    assert.equal(response.status, 200);
  },
);

When('el estudiante envía sus credenciales correctas al sistema', async function (this: VocaPathWorld) {
  await this.login(this.email!, this.password!);
});

When(
  'el estudiante envía el correo {string} y la contraseña {string}',
  async function (this: VocaPathWorld, email: string, password: string) {
    await this.login(email, password);
  },
);

When('un visitante sin sesión consulta el listado de carreras', async function (this: VocaPathWorld) {
  await this.callRaw('get', '/careers');
});

Then('la respuesta incluye un access token', function (this: VocaPathWorld) {
  assert.equal(typeof this.response.body.accessToken, 'string');
  assert.ok(this.response.body.accessToken.length > 20);
});

Then('el navegador recibe una cookie {string} de tipo httpOnly', function (this: VocaPathWorld, name: string) {
  const cookies = (this.response.headers['set-cookie'] ?? []) as unknown as string[];
  const cookie = cookies.find((c) => c.startsWith(`${name}=`));
  assert.ok(cookie, `No llegó la cookie ${name}`);
  assert.match(cookie, /HttpOnly/i);
});

When('el estudiante cierra sesión', async function (this: VocaPathWorld) {
  this.memory.set('cookieAntesDeCerrar', this.refreshCookie);
  await this.call('post', '/auth/logout');
});

When('el estudiante cierra sesión con un access token vencido', async function (this: VocaPathWorld) {
  await this.call('post', '/auth/logout', undefined, 'token.vencido.invalido');
});

Then('la cookie {string} es eliminada', function (this: VocaPathWorld, name: string) {
  const cookies = (this.response.headers['set-cookie'] ?? []) as unknown as string[];
  const cookie = cookies.find((c) => c.startsWith(`${name}=`));
  assert.ok(cookie, `El servidor no envió la cookie ${name}`);
  assert.match(cookie, /^[^=]+=;/);
});

Then('al renovar la sesión el sistema responde con un código {int}', async function (this: VocaPathWorld, status: number) {
  const response = await this.callRaw('post', '/auth/refresh', this.refreshCookie);
  assert.equal(response.status, status, JSON.stringify(response.body));
});

When('el estudiante renueva su sesión', async function (this: VocaPathWorld) {
  this.memory.set('cookieAnterior', this.refreshCookie);
  await this.callRaw('post', '/auth/refresh', this.refreshCookie);
  this.refreshCookie = refreshCookieOf(this.response) ?? this.refreshCookie;
});

Then('el refresh token anterior ya no permite renovar la sesión', async function (this: VocaPathWorld) {
  const response = await this.callRaw('post', '/auth/refresh', this.memory.get('cookieAnterior') as string);
  assert.equal(response.status, 401);
});

Given('el estudiante inicia sesión con sus credenciales', async function (this: VocaPathWorld) {
  const response = await this.login(this.email!, this.password!);
  assert.equal(response.status, 200);
});

When('el estudiante consulta su perfil', async function (this: VocaPathWorld) {
  await this.call('get', '/auth/me');
});

When('un visitante sin sesión consulta su perfil', async function (this: VocaPathWorld) {
  await this.callRaw('get', '/auth/me');
});

Then('el perfil muestra el nombre {string} y el correo {string}', function (this: VocaPathWorld, name: string, email: string) {
  assert.equal(this.response.body.name, name);
  assert.equal(this.response.body.email, email);
});
