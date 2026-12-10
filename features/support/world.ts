// Las variables de entorno deben existir antes de cargar la aplicación compilada.
import './env.js';
import { World, setWorldConstructor, type IWorldOptions } from '@cucumber/cucumber';
import request from 'supertest';
import type { Response } from 'supertest';
import type { INestApplication } from '@nestjs/common';

type Agent = ReturnType<typeof request.agent>;

export class VocaPathWorld extends World {
  app!: INestApplication;
  agent!: Agent;
  accessToken?: string;
  refreshCookie?: string;
  userId?: string;
  email?: string;
  password?: string;
  response!: Response;
  memory = new Map<string, unknown>();

  constructor(options: IWorldOptions) {
    super(options);
  }

  start(app: INestApplication) {
    this.app = app;
    this.agent = request.agent(app.getHttpServer());
    this.accessToken = undefined;
    this.refreshCookie = undefined;
    this.userId = undefined;
    this.email = undefined;
    this.password = undefined;
    this.memory.clear();
  }

  async call(method: 'get' | 'post' | 'put' | 'delete', path: string, body?: object, token = this.accessToken) {
    let req = this.agent[method](path);
    if (token) req = req.set('Authorization', `Bearer ${token}`);
    this.response = await (body ? req.send(body) : req);
    return this.response;
  }

  /** Petición sin cookies ni sesión previa: solo lo que se le entrega. */
  async callRaw(method: 'get' | 'post', path: string, cookie?: string) {
    let req = request(this.app.getHttpServer())[method](path);
    if (cookie) req = req.set('Cookie', cookie);
    this.response = await req;
    return this.response;
  }

  async register(name: string, email: string, password: string) {
    const response = await this.call('post', '/auth/register', { name, email, password, confirmPassword: password }, undefined);
    if (response.status === 201) {
      this.userId = response.body.id;
      this.email = email;
      this.password = password;
    }
    return response;
  }

  async login(email: string, password: string) {
    const response = await this.call('post', '/auth/login', { email, password }, undefined);
    if (response.status === 200) {
      this.accessToken = response.body.accessToken;
      this.refreshCookie = refreshCookieOf(response);
    }
    return response;
  }

  async careerId(name: string, university?: string): Promise<string> {
    const response = await this.call('get', `/careers?search=${encodeURIComponent(name)}`);
    const career = (response.body as { id: string; name: string; universityName: string }[]).find(
      (c) => c.name === name && (!university || c.universityName === university),
    );
    if (!career) throw new Error(`No existe la carrera "${name}"${university ? ` de "${university}"` : ''}`);
    return career.id;
  }
}

export function refreshCookieOf(response: Response): string | undefined {
  const cookies = (response.headers['set-cookie'] ?? []) as unknown as string[];
  return cookies.find((c) => c.startsWith('refresh_token='))?.split(';')[0];
}

setWorldConstructor(VocaPathWorld);
