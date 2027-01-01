import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { describe, expect, it, vi } from 'vitest';
import type { UsersService } from '../users/users.service.js';
import type { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { JwtStrategy } from './strategies/jwt.strategy.js';
import { LocalStrategy } from './strategies/local.strategy.js';

describe('JwtAuthGuard', () => {
  const context = {
    getHandler: () => 'handler',
    getClass: () => 'class',
  } as unknown as ExecutionContext;

  it('deja pasar las rutas marcadas como públicas sin validar el token', () => {
    const reflector = { getAllAndOverride: vi.fn(() => true) } as unknown as Reflector;

    expect(new JwtAuthGuard(reflector).canActivate(context)).toBe(true);
  });

  it('delega en passport cuando la ruta no es pública', () => {
    const reflector = { getAllAndOverride: vi.fn(() => undefined) } as unknown as Reflector;
    const passport = vi.spyOn(AuthGuard('jwt').prototype, 'canActivate').mockReturnValue(false);

    expect(new JwtAuthGuard(reflector).canActivate(context)).toBe(false);
    expect(passport).toHaveBeenCalledWith(context);
  });
});

describe('JwtStrategy.validate', () => {
  const config = { getOrThrow: () => 'secret-de-prueba-de-al-menos-32-caracteres' } as unknown as ConfigService;
  const stored = { id: 'user-1', name: 'Ana', email: 'ana@test.com', passwordHash: 'hash' };

  it('devuelve al usuario sin el hash de contraseña', async () => {
    const users = { findById: vi.fn(async () => stored) } as unknown as UsersService;

    const user = await new JwtStrategy(config, users).validate({ sub: 'user-1', email: 'ana@test.com' });

    expect(user).toEqual({ id: 'user-1', name: 'Ana', email: 'ana@test.com' });
  });

  it('rechaza un token de un usuario que ya no existe', async () => {
    const users = { findById: vi.fn(async () => null) } as unknown as UsersService;

    await expect(new JwtStrategy(config, users).validate({ sub: 'user-9', email: 'x@test.com' })).rejects.toThrow(UnauthorizedException);
  });
});

describe('LocalStrategy.validate', () => {
  it('valida las credenciales con el servicio de autenticación', async () => {
    const auth = { validateUser: vi.fn(async () => ({ id: 'user-1' })) } as unknown as AuthService;

    expect(await new LocalStrategy(auth).validate('ana@test.com', 'password123')).toEqual({ id: 'user-1' });
    expect(auth.validateUser).toHaveBeenCalledWith('ana@test.com', 'password123');
  });
});
