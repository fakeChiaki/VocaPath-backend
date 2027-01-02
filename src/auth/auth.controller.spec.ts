import { UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthController } from './auth.controller.js';
import type { AuthService } from './auth.service.js';
import type { AuthenticatedUser } from './types/authenticated-user.interface.js';

const user: AuthenticatedUser = {
  id: 'user-1',
  name: 'Ana Pérez',
  email: 'ana@test.com',
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-02'),
};

const response = () => ({ cookie: vi.fn(), clearCookie: vi.fn() }) as unknown as Response & { cookie: ReturnType<typeof vi.fn>; clearCookie: ReturnType<typeof vi.fn> };
const requestWith = (cookies?: Record<string, string>) => ({ cookies }) as unknown as Request;

describe('AuthController', () => {
  const service = {
    register: vi.fn(),
    login: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
  };
  let controller: AuthController;

  beforeEach(() => {
    vi.resetAllMocks();
    controller = new AuthController(service as unknown as AuthService);
  });

  it('me devuelve solo id, nombre y correo del usuario autenticado', () => {
    expect(controller.me(user)).toEqual({ id: 'user-1', name: 'Ana Pérez', email: 'ana@test.com' });
  });

  it('register delega en el servicio', () => {
    const dto = { name: 'Ana', email: 'ana@test.com', password: 'password123', confirmPassword: 'password123' };
    service.register.mockReturnValue({ id: 'user-1' });

    expect(controller.register(dto)).toEqual({ id: 'user-1' });
    expect(service.register).toHaveBeenCalledWith(dto);
  });

  it('login entrega el access token en el cuerpo y el refresh token en una cookie httpOnly', async () => {
    service.login.mockResolvedValue({ accessToken: 'access', refreshToken: 'refresh' });
    const res = response();

    const body = await controller.login({ id: 'user-1', email: 'ana@test.com' }, res);

    expect(body).toEqual({ accessToken: 'access', user: { id: 'user-1', email: 'ana@test.com' } });
    expect(res.cookie).toHaveBeenCalledWith(
      'refresh_token',
      'refresh',
      expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/auth' }),
    );
  });

  it.each([
    [undefined, undefined, false, 7],
    ['production', '2', true, 2],
  ])('con NODE_ENV=%s y duración %s la cookie queda secure=%s y dura %s días', async (nodeEnv, days, secure, expected) => {
    vi.stubEnv('NODE_ENV', nodeEnv as string);
    vi.stubEnv('REFRESH_TOKEN_EXPIRES_IN_DAYS', days as string);
    service.login.mockResolvedValue({ accessToken: 'access', refreshToken: 'refresh' });
    const res = response();

    await controller.login({ id: 'user-1', email: 'ana@test.com' }, res);

    expect(res.cookie.mock.calls[0]![2]).toMatchObject({ secure, maxAge: expected * 86_400_000 });
    vi.unstubAllEnvs();
  });

  it('refresh rechaza una petición sin cookie', async () => {
    await expect(controller.refresh(requestWith({}), response())).rejects.toThrow(UnauthorizedException);
    await expect(controller.refresh(requestWith(), response())).rejects.toThrow(UnauthorizedException);
    expect(service.refresh).not.toHaveBeenCalled();
  });

  it('refresh rota la cookie y entrega un access token nuevo', async () => {
    service.refresh.mockResolvedValue({ accessToken: 'access-2', refreshToken: 'refresh-2' });
    const res = response();

    const body = await controller.refresh(requestWith({ refresh_token: 'refresh-1' }), res);

    expect(service.refresh).toHaveBeenCalledWith('refresh-1');
    expect(body).toEqual({ accessToken: 'access-2' });
    expect(res.cookie).toHaveBeenCalledWith('refresh_token', 'refresh-2', expect.any(Object));
  });

  it('logout revoca el token si hay cookie y siempre limpia la cookie', async () => {
    const res = response();

    await controller.logout(requestWith({ refresh_token: 'refresh-1' }), res);

    expect(service.logout).toHaveBeenCalledWith('refresh-1');
    expect(res.clearCookie).toHaveBeenCalledWith('refresh_token', { path: '/auth' });
  });

  it('logout sin cookie no falla ni llama al servicio', async () => {
    const res = response();

    await controller.logout(requestWith(), res);

    expect(service.logout).not.toHaveBeenCalled();
    expect(res.clearCookie).toHaveBeenCalled();
  });
});
