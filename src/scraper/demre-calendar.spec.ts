import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../test/support/fake-db.js';
import { buildPaesDates, dateStatus, parseCalendarEvents } from './demre/demre-calendar.parser.js';
import { DemreCalendarScraper } from './demre/demre-calendar.scraper.js';
import { download } from './demre/download.js';

vi.mock('./demre/download.js', () => ({ download: vi.fn() }));

const li = (month: string, day: string, text: string) =>
  `<li><span class="port-mes">${month}</span><span class="port-dia">${day}</span><p>${text}</p></li>`;
const page = (...blocks: string[]) => `<section class="calendario-pagina">${blocks.join('')}</section>`;
const year = (value: number, ...items: string[]) => `<h2>Proceso Año ${value}</h2><ul>${items.join('')}</ul>`;

const FULL = page(
  year(
    2026,
    li('Jun', '2', 'Se inicia etapa de inscripción PAES Regular'),
    li('Jul', '2', 'Finaliza etapa de inscripción PAES Regular'),
    li('Nov', '30', 'Rendición PAES Competencia Lectora'),
    li('Nov', '30', 'Rendición PAES Competencia Matemática 1'),
    li('Dic', '1', 'Rendición PAES Competencia Matemática 2'),
    li('Dic', '1', 'Rendición PAES electiva de Ciencias'),
    li('Dic', '2', 'Rendición PAES electiva de Historia'),
  ),
  year(
    2027,
    li('Ene', '4', 'Resultados de puntajes PAES Regular'),
    li('Ene', '4', 'Inicio etapa de postulaciones'),
    li('Ene', '7', 'Finaliza etapa de postulaciones'),
    li('Ene', '18', 'Resultados del proceso de selección'),
    li('Ene', '19', 'Proceso de matrícula: inicio de primera etapa'),
    li('Feb', '3', 'Proceso de matrícula: cierre de segunda etapa'),
  ),
);

describe('parseCalendarEvents', () => {
  it('fecha cada evento con el año de su encabezado y limpia los espacios', () => {
    const html = page(year(2026, li(' Diciembre ', ' 9 ', '  Rendición   PAES  ')), year(2027, li('Ene', '15', 'Otro')));

    expect(parseCalendarEvents(html)).toEqual([
      { date: '2026-12-09', text: 'Rendición PAES' },
      { date: '2027-01-15', text: 'Otro' },
    ]);
  });

  it('ignora listas sin año y elementos sin mes, día o texto', () => {
    const html = page(
      `<ul>${li('Ene', '1', 'Antes de cualquier año')}</ul>`,
      '<h2>Año 2027</h2>',
      '<h2>Notas</h2>',
      `<div>${li('Ene', '2', 'Fuera de una lista')}</div>`,
      `<ul>${li('xyz', '3', 'Mes inválido')}${li('Ene', '', 'Sin día')}${li('Ene', '4', '')}${li('Mar', '5', 'Válido')}</ul>`,
    );

    expect(parseCalendarEvents(html)).toEqual([{ date: '2027-03-05', text: 'Válido' }]);
  });
});

describe('buildPaesDates', () => {
  it('arma las once fechas del proceso con su fase, ícono y etiqueta', () => {
    const { dates, missing } = buildPaesDates(parseCalendarEvents(FULL), '2026-06-01');

    expect(missing).toEqual([]);
    expect(dates.map((d) => [d.phase, d.title, d.icon, d.dateLabel])).toEqual([
      ['Inscripción', 'Inicio inscripción PAES', '📝', '2 de junio de 2026'],
      ['Inscripción', 'Cierre de inscripción', '⏳', '2 de julio de 2026'],
      ['Rendición', 'Comp. Lectora', '📖', '30 de noviembre de 2026'],
      ['Rendición', 'Comp. Matemática 1', '🧮', '30 de noviembre de 2026'],
      ['Rendición', 'Comp. Matemática 2 (electiva)', '📐', '1 de diciembre de 2026'],
      ['Rendición', 'Ciencias (electiva)', '🔬', '1 de diciembre de 2026'],
      ['Rendición', 'Historia y Cs. Sociales (electiva)', '🌎', '2 de diciembre de 2026'],
      ['Resultados', 'Publicación de puntajes', '🎯', '4 de enero de 2027'],
      ['Postulación', 'Postulación a universidades', '🏛️', '4 al 7 de enero de 2027'],
      ['Resultados', 'Resultados de selección', '✅', '18 de enero de 2027'],
      ['Matrícula', 'Proceso de matrícula', '🎓', '19 de enero al 3 de febrero de 2027'],
    ]);
    expect(dates[8]).toMatchObject({ dateStart: '2027-01-04', dateEnd: '2027-01-07', status: 'Programado' });
  });

  it('escribe ambos años cuando el plazo cruza de un año a otro', () => {
    const events = [
      { date: '2026-12-28', text: 'Inicio etapa de postulaciones' },
      { date: '2027-01-05', text: 'Finaliza etapa de postulaciones' },
    ];

    expect(buildPaesDates(events, '2026-06-01').dates[0]!.dateLabel).toBe('28 de diciembre de 2026 al 5 de enero de 2027');
  });

  it('informa como faltante una fecha sin inicio o sin término', () => {
    const { dates, missing } = buildPaesDates([{ date: '2027-01-04', text: 'Inicio etapa de postulaciones' }], '2026-06-01');

    expect(dates).toEqual([]);
    expect(missing).toHaveLength(11);
    expect(missing).toContain('Postulación a universidades');
  });

  it('solo reconoce el evento cuando la frase está al comienzo', () => {
    const events = [{ date: '2027-01-04', text: 'Aviso: resultados de puntajes PAES Regular' }];

    expect(buildPaesDates(events, '2026-06-01').dates).toEqual([]);
  });
});

describe('dateStatus', () => {
  it.each([
    ['2027-01-01', '2027-01-01', 'Finalizado'],
    ['2027-01-01', '2027-01-02', 'Próximo'],
    ['2027-02-16', '2027-02-16', 'Próximo'],
    ['2027-02-17', '2027-02-17', 'Programado'],
  ])('del %s al %s, visto el 2 de enero, está %s', (start, end, status) => {
    expect(dateStatus(start, end, '2027-01-02')).toBe(status);
  });
});

describe('DemreCalendarScraper: registro de la corrida', () => {
  const encode = (html: string) => new TextEncoder().encode(html);
  const run = (database: ReturnType<typeof fakeDb>) => new DemreCalendarScraper(database.db).run();
  const scrapeRun = (database: ReturnType<typeof fakeDb>, call: number) =>
    database.argsOf('values', call)![0] as Record<string, unknown>;

  beforeEach(() => {
    vi.mocked(download).mockReset();
  });

  it('con el calendario completo registra éxito y borra las fechas que ya no están', async () => {
    vi.mocked(download).mockResolvedValue(encode(FULL));
    const database = fakeDb(Array.from({ length: 11 }, (_, i) => ({ id: `d${i}` })));

    expect(await run(database)).toBe(11);

    expect(database.calls.map((c) => c[0])).toEqual(['insert', 'delete', 'insert']);
    expect(scrapeRun(database, 1)).toMatchObject({ target: 'paes_dates', status: 'success', itemsUpdated: 11, errorMessage: null });
    expect((database.argsOf('values')![0] as object[])[0]).toMatchObject({ sourceUrl: 'https://demre.cl/calendario' });
    expect(Object.keys((database.argsOf('onConflictDoUpdate')![0] as { set: object }).set)).toHaveLength(7);
  });

  it('con fechas faltantes registra cuáles faltan', async () => {
    vi.mocked(download).mockResolvedValue(encode(page(year(2027, li('Ene', '4', 'Resultados de puntajes PAES Regular')))));
    const database = fakeDb([{ id: 'd1' }]);

    await run(database);

    expect(scrapeRun(database, 1)).toMatchObject({ status: 'partial', itemsUpdated: 1 });
    expect(scrapeRun(database, 1).errorMessage).toMatch(/^Calendario DEMRE: no se encontraron Inicio inscripción PAES, Cierre/);
  });

  it('si la descarga falla registra el error y lo propaga', async () => {
    vi.mocked(download).mockRejectedValue(new Error('sin red'));
    const database = fakeDb();

    await expect(run(database)).rejects.toThrow('sin red');

    expect(scrapeRun(database, 0)).toMatchObject({ target: 'paes_dates', status: 'failure', errorMessage: 'sin red' });
  });
});
