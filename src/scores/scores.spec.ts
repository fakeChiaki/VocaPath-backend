import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../test/support/fake-db.js';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.interface.js';
import { ScoresController } from './scores.controller.js';
import { ScoresService } from './scores.service.js';

describe('ScoresService', () => {
  it('findAll lista los puntajes del usuario', async () => {
    const rows = [{ factor: 'nem', value: 800 }];

    expect(await new ScoresService(fakeDb(rows).db).findAll('user-1')).toEqual(rows);
  });

  it('setManual elimina el intento de prueba que originó el puntaje anterior', async () => {
    const { db, calls } = fakeDb([{ attemptId: 'attempt-1' }]);

    await new ScoresService(db).setManual('user-1', 'lectora', 700);

    expect(calls.map((c) => c[0])).toEqual(['select', 'delete', 'insert']);
  });

  it('setManual guarda el puntaje como manual sin borrar nada si no venía de una prueba', async () => {
    const { db, calls, argsOf } = fakeDb([{ attemptId: null }]);

    await new ScoresService(db).setManual('user-1', 'nem', 850);

    expect(calls.map((c) => c[0])).toEqual(['select', 'insert']);
    expect(argsOf('values')![0]).toMatchObject({ userId: 'user-1', factor: 'nem', value: 850, source: 'manual' });
  });

  it('setManual sobrescribe el puntaje existente y lo desvincula de la prueba', async () => {
    const { db, argsOf } = fakeDb([]);

    await new ScoresService(db).setManual('user-1', 'nem', 850);

    const conflict = argsOf('onConflictDoUpdate')![0] as { target: unknown[]; set: object };
    expect(conflict.target).toHaveLength(2);
    expect(conflict.set).toMatchObject({ value: 850, source: 'manual', attemptId: null });
  });

  it('upsertFromAttempt sobrescribe el puntaje existente con el de la prueba', async () => {
    const { db, argsOf } = fakeDb();

    await new ScoresService(db).upsertFromAttempt('user-1', 'lectora', 588, 'attempt-1');

    const conflict = argsOf('onConflictDoUpdate')![0] as { target: unknown[]; set: object };
    expect(conflict.target).toHaveLength(2);
    expect(conflict.set).toMatchObject({ value: 588, source: 'paes_attempt', attemptId: 'attempt-1' });
  });

  it('setManual crea el puntaje cuando no existía', async () => {
    const { db, calls } = fakeDb([]);

    await new ScoresService(db).setManual('user-1', 'nem', 850);

    expect(calls.map((c) => c[0])).toEqual(['select', 'insert']);
  });

  it('upsertFromAttempt registra el puntaje con origen de la prueba y su intento', async () => {
    const { db, argsOf } = fakeDb();

    await new ScoresService(db).upsertFromAttempt('user-1', 'lectora', 588, 'attempt-1');

    expect(argsOf('values')![0]).toMatchObject({ factor: 'lectora', value: 588, source: 'paes_attempt', attemptId: 'attempt-1' });
  });

  it('remove falla si no hay puntaje registrado', async () => {
    await expect(new ScoresService(fakeDb([]).db).remove('user-1', 'nem')).rejects.toThrow(NotFoundException);
  });

  it('remove de un puntaje de prueba borra el intento completo', async () => {
    const { db, calls } = fakeDb([{ id: 's1', attemptId: 'attempt-1' }]);

    await new ScoresService(db).remove('user-1', 'lectora');

    expect(calls.map((c) => c[0])).toEqual(['select', 'delete']);
    expect(calls[1]).toEqual(['delete', 'where']);
  });

  it('remove de un puntaje manual borra solo ese puntaje', async () => {
    const { db, calls } = fakeDb([{ id: 's1', attemptId: null }]);

    await new ScoresService(db).remove('user-1', 'nem');

    expect(calls.map((c) => c[0])).toEqual(['select', 'delete']);
  });
});

describe('ScoresController', () => {
  const user = { id: 'user-1' } as AuthenticatedUser;
  const service = { findAll: vi.fn(async () => []), setManual: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) };
  const controller = new ScoresController(service as unknown as ScoresService);

  it('findAll delega con el id del usuario', async () => {
    await controller.findAll(user);

    expect(service.findAll).toHaveBeenCalledWith('user-1');
  });

  it('setManual valida la materia y delega el valor', async () => {
    await controller.setManual(user, 'nem', { value: 850 });

    expect(service.setManual).toHaveBeenCalledWith('user-1', 'nem', 850);
  });

  it('rechaza una materia que no existe', () => {
    expect(() => controller.setManual(user, 'fisica', { value: 700 })).toThrow(BadRequestException);
    expect(() => controller.remove(user, 'fisica')).toThrow(BadRequestException);
  });

  it('remove valida la materia y delega', async () => {
    await controller.remove(user, 'matematica2');

    expect(service.remove).toHaveBeenCalledWith('user-1', 'matematica2');
  });
});
