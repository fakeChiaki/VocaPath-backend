import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertSafeJwtSecret, configureApp } from './app.setup.js';

describe('assertSafeJwtSecret', () => {
  it('no valida el secreto fuera de producción', () => {
    expect(() => assertSafeJwtSecret('change-me', 'development')).not.toThrow();
    expect(() => assertSafeJwtSecret(undefined, 'test')).not.toThrow();
  });

  it('rechaza en producción un secreto ausente, de ejemplo o demasiado corto', () => {
    expect(() => assertSafeJwtSecret(undefined, 'production')).toThrow(/JWT_SECRET/);
    expect(() => assertSafeJwtSecret('change-me', 'production')).toThrow(/JWT_SECRET/);
    expect(() => assertSafeJwtSecret('corto', 'production')).toThrow(/JWT_SECRET/);
  });

  it('acepta en producción un secreto de al menos 32 caracteres', () => {
    expect(() => assertSafeJwtSecret('x'.repeat(32), 'production')).not.toThrow();
  });
});

describe('configureApp', () => {
  const originalOrigin = process.env.FRONTEND_URL;
  afterEach(() => {
    if (originalOrigin === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = originalOrigin;
  });

  const fakeApp = () => ({ use: vi.fn(), useGlobalPipes: vi.fn(), enableCors: vi.fn() });

  it('activa cookies, validación estricta y CORS con credenciales para el frontend', () => {
    process.env.FRONTEND_URL = 'https://vocapath.test';
    const app = fakeApp();

    configureApp(app as unknown as INestApplication);

    expect(app.use).toHaveBeenCalledTimes(1);
    expect(app.useGlobalPipes.mock.calls[0]![0]).toBeInstanceOf(ValidationPipe);
    expect(app.enableCors).toHaveBeenCalledWith({ origin: 'https://vocapath.test', credentials: true });
  });

  it('permite por defecto el origen del servidor de desarrollo del frontend', () => {
    delete process.env.FRONTEND_URL;
    const app = fakeApp();

    configureApp(app as unknown as INestApplication);

    expect(app.enableCors).toHaveBeenCalledWith({ origin: 'http://localhost:5173', credentials: true });
  });
});
