import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../test/support/fake-db.js';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.interface.js';
import type { CareersService } from '../careers/careers.service.js';
import { FavoritesController } from './favorites.controller.js';
import { FavoritesService } from './favorites.service.js';

const careers = { findByIds: vi.fn(async (ids: string[]) => ids.map((id) => ({ id }))), findById: vi.fn(async () => ({})) };

describe('FavoritesService', () => {
  it('findAll entrega las carreras favoritas completas', async () => {
    const service = new FavoritesService(fakeDb([{ careerId: 'c1' }, { careerId: 'c2' }]).db, careers as unknown as CareersService);

    expect(await service.findAll('user-1')).toEqual([{ id: 'c1' }, { id: 'c2' }]);
    expect(careers.findByIds).toHaveBeenCalledWith(['c1', 'c2']);
  });

  it('add verifica que la carrera exista y la guarda sin duplicar', async () => {
    const { db, calls, argsOf } = fakeDb();

    await new FavoritesService(db, careers as unknown as CareersService).add('user-1', 'c1');

    expect(careers.findById).toHaveBeenCalledWith('c1');
    expect(argsOf('values')![0]).toEqual({ userId: 'user-1', careerId: 'c1' });
    expect(calls[0]).toContain('for');
    expect(calls[2]).toContain('onConflictDoNothing');
  });

  const tenFavorites = Array.from({ length: 10 }, (_, i) => ({ careerId: `c${i + 1}` }));

  it('add rechaza una carrera nueva cuando ya hay 10 favoritas', async () => {
    const { db, argsOf } = fakeDb([], tenFavorites);

    const add = new FavoritesService(db, careers as unknown as CareersService).add('user-1', 'c11');

    await expect(add).rejects.toThrow('Puedes marcar como máximo 10 carreras favoritas');
    expect(argsOf('values')).toBeUndefined();
  });

  it('add acepta volver a marcar una favorita aunque ya haya 10', async () => {
    const { db } = fakeDb([], tenFavorites);

    await expect(new FavoritesService(db, careers as unknown as CareersService).add('user-1', 'c1')).resolves.toBeUndefined();
  });

  it('remove borra la favorita del usuario', async () => {
    const { db, calls } = fakeDb();

    await new FavoritesService(db, careers as unknown as CareersService).remove('user-1', 'c1');

    expect(calls[0]).toEqual(['delete', 'where']);
  });
});

describe('FavoritesController', () => {
  const user = { id: 'user-1' } as AuthenticatedUser;
  const service = { findAll: vi.fn(async () => []), add: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) };
  const controller = new FavoritesController(service as unknown as FavoritesService);

  it('delega listar, agregar y quitar con el id del usuario', async () => {
    await controller.findAll(user);
    await controller.add(user, 'c1');
    await controller.remove(user, 'c1');

    expect(service.findAll).toHaveBeenCalledWith('user-1');
    expect(service.add).toHaveBeenCalledWith('user-1', 'c1');
    expect(service.remove).toHaveBeenCalledWith('user-1', 'c1');
  });
});
