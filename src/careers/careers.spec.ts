import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../test/support/fake-db.js';
import { CareersController } from './careers.controller.js';
import { CareersService } from './careers.service.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

describe('CareersService', () => {
  it('findAll sin filtros no agrega condiciones', async () => {
    const { db, calls } = fakeDb([{ id: A }]);

    expect(await new CareersService(db).findAll({})).toEqual([{ id: A }]);
    expect(calls[0]).not.toContain('where');
  });

  it('findAll aplica los filtros de universidad y búsqueda', async () => {
    const { db, calls } = fakeDb([]);

    await new CareersService(db).findAll({ universityId: A, search: 'derecho' });

    expect(calls[0]).toContain('where');
  });

  it('findByIds y findByAreaCodes devuelven lista vacía sin consultar si no hay valores', async () => {
    const { db, calls } = fakeDb();
    const service = new CareersService(db);

    expect(await service.findByIds([])).toEqual([]);
    expect(await service.findByAreaCodes([])).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it('findByIds y findByAreaCodes consultan cuando hay valores', async () => {
    const { db } = fakeDb([{ id: A }], [{ id: B }]);
    const service = new CareersService(db);

    expect(await service.findByIds([A])).toEqual([{ id: A }]);
    expect(await service.findByAreaCodes(['salud'])).toEqual([{ id: B }]);
  });

  it('findById devuelve la carrera o responde 404', async () => {
    expect(await new CareersService(fakeDb([{ id: A }]).db).findById(A)).toEqual({ id: A });
    await expect(new CareersService(fakeDb([]).db).findById(A)).rejects.toThrow(NotFoundException);
  });

  it('compare conserva el orden pedido y falla si falta alguna carrera', async () => {
    const found = new CareersService(fakeDb([{ id: B }, { id: A }]).db);
    expect((await found.compare([A, B])).map((c) => c.id)).toEqual([A, B]);

    await expect(new CareersService(fakeDb([{ id: A }]).db).compare([A, B])).rejects.toThrow(NotFoundException);
  });

  it('compare informa la diferencia de puntaje de corte de cada carrera respecto de la otra', async () => {
    const service = new CareersService(fakeDb([{ id: A, cutoffScore: 882.3 }, { id: B, cutoffScore: 650 }]).db);

    expect((await service.compare([A, B])).map((c) => c.cutoffDifference)).toEqual([232.3, -232.3]);
  });

  it('compare conserva los dos decimales de la diferencia, igual en ambos sentidos', async () => {
    const service = new CareersService(fakeDb([{ id: A, cutoffScore: 591.05 }, { id: B, cutoffScore: 589.1 }]).db);

    expect((await service.compare([A, B])).map((c) => c.cutoffDifference)).toEqual([1.95, -1.95]);
  });

  it('compare no informa diferencia si falta un puntaje de corte', async () => {
    const service = new CareersService(fakeDb([{ id: A, cutoffScore: 882.3 }, { id: B, cutoffScore: null }]).db);

    expect((await service.compare([A, B])).map((c) => c.cutoffDifference)).toEqual([null, null]);
  });

  it('compare ignora ids repetidos', async () => {
    const service = new CareersService(fakeDb([{ id: A }]).db);

    expect(await service.compare([A, A])).toHaveLength(1);
  });
});

describe('CareersController', () => {
  const service = { findAll: vi.fn(async () => []), findById: vi.fn(async () => ({})), compare: vi.fn(async () => []) };
  const controller = new CareersController(service as unknown as CareersService);

  it('findAll y findOne delegan', async () => {
    await controller.findAll(A, 'derecho');
    await controller.findOne(A);

    expect(service.findAll).toHaveBeenCalledWith({ universityId: A, search: 'derecho' });
    expect(service.findById).toHaveBeenCalledWith(A);
  });

  it('compare exige exactamente dos ids distintos', () => {
    expect(() => controller.compare(undefined)).toThrow(BadRequestException);
    expect(() => controller.compare(A)).toThrow(BadRequestException);
    expect(() => controller.compare(`${A},${A}`)).toThrow(BadRequestException);
    expect(() => controller.compare(`${A},${B},${A}`)).toThrow(BadRequestException);
  });

  it('compare exige ids con formato UUID', () => {
    expect(() => controller.compare('uno,dos')).toThrow(BadRequestException);
  });

  it('compare delega cuando los ids son válidos, ignorando espacios', async () => {
    await controller.compare(` ${A} , ${B} `);

    expect(service.compare).toHaveBeenCalledWith([A, B]);
  });
});
