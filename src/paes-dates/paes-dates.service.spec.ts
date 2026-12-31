import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../test/support/fake-db.js';
import { PaesDatesService } from './paes-dates.service.js';

describe('PaesDatesService', () => {
  it('findAll recalcula el estado según la fecha actual y conserva el guardado si no hay fechas', async () => {
    const rows = [
      { title: 'pasada', dateStart: '2000-01-01', dateEnd: '2000-01-01', status: 'Próximo' },
      { title: 'lejana', dateStart: '2999-01-01', dateEnd: '2999-01-02', status: 'Próximo' },
      { title: 'sin fecha', dateStart: null, dateEnd: null, status: 'Programado' },
    ];

    const dates = await new PaesDatesService(fakeDb(rows).db).findAll();

    expect(dates.map((d) => d.status)).toEqual(['Finalizado', 'Programado', 'Programado']);
  });
});
