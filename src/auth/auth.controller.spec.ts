import { describe, expect, it } from 'vitest';
import { AuthController } from './auth.controller.js';
import type { AuthService } from './auth.service.js';
import type { AuthenticatedUser } from './types/authenticated-user.interface.js';

describe('AuthController.me', () => {
  const user: AuthenticatedUser = {
    id: 'user-1',
    name: 'Ana Pérez',
    email: 'ana@test.com',
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-02'),
  };

  it('devuelve solo id, nombre y correo del usuario autenticado', () => {
    const controller = new AuthController({} as AuthService);

    expect(controller.me(user)).toEqual({ id: 'user-1', name: 'Ana Pérez', email: 'ana@test.com' });
  });
});
