import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../test/support/fake-db.js';
import type { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';

const dto = { name: 'Ana', email: 'ana@test.com', password: 'password123', confirmPassword: 'password123' };
const storedUser = { id: 'user-1', name: 'Ana', email: 'ana@test.com', passwordHash: 'hash', createdAt: new Date(), updatedAt: new Date() };

function build(options: { users?: Partial<Record<keyof UsersService, unknown>>; results?: unknown[]; days?: string } = {}) {
  const users = { findByEmail: vi.fn(), findById: vi.fn(), create: vi.fn(), ...options.users } as unknown as UsersService;
  const jwt = { sign: vi.fn(() => 'access-token') } as unknown as JwtService;
  const config = { get: vi.fn(() => options.days) } as unknown as ConfigService;
  const database = fakeDb(...(options.results ?? []));
  return { service: new AuthService(users, jwt, config, database.db), users, jwt, database };
}

describe('AuthService.register', () => {
  it('rechaza contraseñas que no coinciden', async () => {
    const { service } = build();

    await expect(service.register({ ...dto, confirmPassword: 'otra' })).rejects.toThrow(BadRequestException);
  });

  it('rechaza un correo ya registrado', async () => {
    const { service } = build({ users: { findByEmail: vi.fn(async () => storedUser) } });

    await expect(service.register(dto)).rejects.toThrow(ConflictException);
  });

  it('crea la cuenta con la contraseña hasheada y no devuelve el hash', async () => {
    const create = vi.fn(async (input: { passwordHash: string }) => ({ ...storedUser, passwordHash: input.passwordHash }));
    const { service } = build({ users: { findByEmail: vi.fn(async () => null), create } });

    const result = await service.register(dto);

    expect(result).not.toHaveProperty('passwordHash');
    expect(result.email).toBe('ana@test.com');
    const hash = create.mock.calls[0]![0].passwordHash;
    expect(hash).not.toBe('password123');
    expect(await bcrypt.compare('password123', hash)).toBe(true);
  });

  it.each([{ code: '23505' }, { cause: { code: '23505' } }])('traduce la violación de unicidad (%o) a 409', async (error) => {
    const { service } = build({ users: { findByEmail: vi.fn(async () => null), create: vi.fn(async () => Promise.reject(error)) } });

    await expect(service.register(dto)).rejects.toThrow(ConflictException);
  });

  it('propaga cualquier otro error de la base de datos', async () => {
    const boom = new Error('conexión perdida');
    const { service } = build({ users: { findByEmail: vi.fn(async () => null), create: vi.fn(async () => Promise.reject(boom)) } });

    await expect(service.register(dto)).rejects.toBe(boom);
  });
});

describe('AuthService.validateUser', () => {
  it('rechaza un correo inexistente', async () => {
    const { service } = build({ users: { findByEmail: vi.fn(async () => null) } });

    await expect(service.validateUser('x@test.com', 'password123')).rejects.toThrow(UnauthorizedException);
  });

  it('rechaza una contraseña incorrecta', async () => {
    const passwordHash = await bcrypt.hash('password123', 4);
    const { service } = build({ users: { findByEmail: vi.fn(async () => ({ ...storedUser, passwordHash })) } });

    await expect(service.validateUser('ana@test.com', 'incorrecta')).rejects.toThrow(UnauthorizedException);
  });

  it('devuelve al usuario sin el hash cuando las credenciales son correctas', async () => {
    const passwordHash = await bcrypt.hash('password123', 4);
    const { service } = build({ users: { findByEmail: vi.fn(async () => ({ ...storedUser, passwordHash })) } });

    const user = await service.validateUser('ana@test.com', 'password123');

    expect(user).not.toHaveProperty('passwordHash');
    expect(user.id).toBe('user-1');
  });
});

describe('AuthService.login', () => {
  it('firma el access token con id y correo, y guarda solo el hash del refresh token', async () => {
    const { service, jwt, database } = build();

    const tokens = await service.login({ id: 'user-1', email: 'ana@test.com' });

    expect(jwt.sign).toHaveBeenCalledWith({ sub: 'user-1', email: 'ana@test.com' });
    expect(tokens.accessToken).toBe('access-token');
    const stored = database.argsOf('values')![0] as { userId: string; tokenHash: string; expiresAt: Date };
    expect(stored.userId).toBe('user-1');
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.tokenHash).not.toBe(tokens.refreshToken);
  });

  it('usa la duración configurada para vencer el refresh token', async () => {
    const { service, database } = build({ days: '1' });

    await service.login({ id: 'user-1', email: 'ana@test.com' });

    const { expiresAt } = database.argsOf('values')![0] as { expiresAt: Date };
    const hours = (expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23);
    expect(hours).toBeLessThanOrEqual(24);
  });
});

describe('AuthService.refresh', () => {
  const valid = { id: 'token-1', userId: 'user-1', revokedAt: null, expiresAt: new Date(Date.now() + 60_000) };

  it.each([
    ['no existe', []],
    ['está revocado', [{ ...valid, revokedAt: new Date() }]],
    ['venció', [{ ...valid, expiresAt: new Date(Date.now() - 1000) }]],
  ])('rechaza un refresh token que %s', async (_name, rows) => {
    const { service } = build({ results: [rows] });

    await expect(service.refresh('token')).rejects.toThrow(UnauthorizedException);
  });

  it('rechaza si el usuario ya no existe', async () => {
    const { service } = build({ results: [[valid]], users: { findById: vi.fn(async () => null) } });

    await expect(service.refresh('token')).rejects.toThrow(UnauthorizedException);
  });

  it('rechaza si otra petición ya usó el token (rotación atómica)', async () => {
    const { service } = build({ results: [[valid], []], users: { findById: vi.fn(async () => storedUser) } });

    await expect(service.refresh('token')).rejects.toThrow(UnauthorizedException);
  });

  it('rota el token: revoca el anterior y entrega access y refresh nuevos', async () => {
    const { service } = build({ results: [[valid], [{ id: 'token-1' }], []], users: { findById: vi.fn(async () => storedUser) } });

    const tokens = await service.refresh('token');

    expect(tokens.accessToken).toBe('access-token');
    expect(tokens.refreshToken).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('AuthService: mensajes de error', () => {
  it.each([
    ['contraseñas distintas', () => build().service.register({ ...dto, confirmPassword: 'otra' }), 'Las contraseñas no coinciden'],
    ['correo repetido', () => build({ users: { findByEmail: vi.fn(async () => storedUser) } }).service.register(dto), 'Ya existe una cuenta con ese correo'],
    ['correo inexistente', () => build({ users: { findByEmail: vi.fn(async () => null) } }).service.validateUser('x@test.com', 'a'), 'Credenciales inválidas'],
    ['token desconocido', () => build({ results: [[]] }).service.refresh('token'), 'Sesión inválida o expirada'],
  ])('informa %s', async (_caso, action, message) => {
    await expect(action()).rejects.toThrow(message);
  });

  it('un token revocado se rechaza antes de buscar al usuario', async () => {
    const revoked = { id: 'token-1', userId: 'user-1', revokedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) };
    const { service, users } = build({ results: [[revoked]] });

    await expect(service.refresh('token')).rejects.toThrow('Sesión inválida o expirada');
    expect(users.findById).not.toHaveBeenCalled();
  });
});

describe('AuthService.logout', () => {
  it('revoca el refresh token indicado', async () => {
    const { service, database } = build();

    await service.logout('token');

    expect(database.calls[0]).toEqual(['update', 'set', 'where']);
    expect(database.argsOf('set')![0]).toHaveProperty('revokedAt');
  });
});
