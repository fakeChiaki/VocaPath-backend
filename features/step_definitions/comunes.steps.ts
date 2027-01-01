import assert from 'node:assert/strict';
import { Given, Then } from '@cucumber/cucumber';
import type { VocaPathWorld } from '../support/world.js';

let sequence = 0;

Given('que el estudiante tiene sesión iniciada', async function (this: VocaPathWorld) {
  const email = `estudiante${++sequence}-${Date.now()}@test.com`;
  const registered = await this.register('Estudiante de Prueba', email, 'password123');
  assert.equal(registered.status, 201);
  const session = await this.login(email, 'password123');
  assert.equal(session.status, 200);
});

Then('el sistema responde con un código {int}', function (this: VocaPathWorld, status: number) {
  assert.equal(this.response.status, status, JSON.stringify(this.response.body));
});

Then('el mensaje de error es {string}', function (this: VocaPathWorld, message: string) {
  const actual = this.response.body.message;
  const messages = Array.isArray(actual) ? actual : [actual];
  assert.ok(messages.includes(message), `Mensaje recibido: ${JSON.stringify(actual)}`);
});
