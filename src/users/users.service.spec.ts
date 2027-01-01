import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../test/support/fake-db.js';
import { UsersService } from './users.service.js';

const user = { id: 'user-1', name: 'Ana', email: 'ana@test.com', passwordHash: 'hash' };

describe('UsersService', () => {
  it('findByEmail devuelve al usuario o null', async () => {
    expect(await new UsersService(fakeDb([user]).db).findByEmail('ana@test.com')).toEqual(user);
    expect(await new UsersService(fakeDb([]).db).findByEmail('nadie@test.com')).toBeNull();
  });

  it('findById devuelve al usuario o null', async () => {
    expect(await new UsersService(fakeDb([user]).db).findById('user-1')).toEqual(user);
    expect(await new UsersService(fakeDb([]).db).findById('otro')).toBeNull();
  });

  it('create guarda el correo normalizado y devuelve el usuario creado', async () => {
    const { db, argsOf } = fakeDb([user]);

    const created = await new UsersService(db).create({ name: 'Ana', email: '  ANA@Test.com ', passwordHash: 'hash' });

    expect(created).toEqual(user);
    expect(argsOf('values')![0]).toMatchObject({ email: 'ana@test.com', name: 'Ana' });
  });
});
