import { NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../test/support/fake-db.js';
import { UniversitiesService } from './universities.service.js';

describe('UniversitiesService', () => {
  it('lista las universidades ordenadas por nombre', async () => {
    const { db, calls } = fakeDb([{ name: 'UCT' }]);

    expect(await new UniversitiesService(db).findAll()).toEqual([{ name: 'UCT' }]);
    expect(calls[0]).toContain('orderBy');
  });

  it('entrega una universidad o responde que no existe', async () => {
    const { db } = fakeDb([{ id: 'u1' }], []);
    const service = new UniversitiesService(db);

    expect(await service.findById('u1')).toEqual({ id: 'u1' });
    await expect(service.findById('zz')).rejects.toThrow(NotFoundException);
  });
});
