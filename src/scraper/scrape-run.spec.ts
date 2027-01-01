import type { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../test/support/fake-db.js';
import { recordScrapeRun } from './scrape-run.js';

const logger = () => ({ log: vi.fn() }) as unknown as Logger & { log: ReturnType<typeof vi.fn> };

describe('recordScrapeRun', () => {
  it('registra una corrida exitosa y devuelve las carreras actualizadas', async () => {
    const { db, argsOf } = fakeDb();
    const log = logger();

    const updated = await recordScrapeRun(db, log, 'UFRO', async () => ({ itemsUpdated: 44, failures: [] }));

    expect(updated).toBe(44);
    expect(argsOf('values')![0]).toMatchObject({ target: 'careers', status: 'success', itemsUpdated: 44, errorMessage: null });
    expect(log.log).toHaveBeenCalledWith(expect.stringContaining('UFRO sincronizadas: 44'));
  });

  it('marca la corrida como parcial y resume las primeras páginas que fallaron', async () => {
    const { db, argsOf } = fakeDb();

    await recordScrapeRun(db, logger(), 'UCT', async () => ({ itemsUpdated: 40, failures: ['a', 'b', 'c', 'd'] }));

    expect(argsOf('values')![0]).toMatchObject({
      status: 'partial',
      errorMessage: 'UCT: 4 páginas fallaron (a, b, c)',
    });
  });

  it('registra la falla con su mensaje y vuelve a lanzar el error', async () => {
    const { db, argsOf } = fakeDb();

    await expect(
      recordScrapeRun(db, logger(), 'UST', async () => {
        throw new Error('sin red');
      }),
    ).rejects.toThrow('sin red');

    expect(argsOf('values')![0]).toMatchObject({ status: 'failure', errorMessage: 'UST: sin red' });
  });

  it('describe como texto los errores que no son instancias de Error', async () => {
    const { db, argsOf } = fakeDb();

    await expect(recordScrapeRun(db, logger(), 'UMayor', async () => Promise.reject('fallo raro'))).rejects.toBe('fallo raro');

    expect(argsOf('values')![0]).toMatchObject({ errorMessage: 'UMayor: fallo raro' });
  });
});
