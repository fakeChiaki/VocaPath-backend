import { describe, expect, it, vi } from 'vitest';
import * as pages from '../../test/fixtures/scraper-pages.js';
import { fakeDb } from '../../test/support/fake-db.js';
import type { DrizzleDb } from '../database/database.types.js';
import { DemreCalendarScraper } from './demre/demre-calendar.scraper.js';
import { DemreOfferScraper } from './demre/demre-offer.scraper.js';
import { download } from './demre/download.js';
import { readPdfPages } from './demre/pdf-pages.js';
import { fetchHtml } from './http.js';
import { ScraperRunner } from './scraper-runner.service.js';
import { UautonomaCareerScraper } from './uautonoma/uautonoma-career.scraper.js';
import { UctCareerScraper } from './uct/uct-career.scraper.js';
import { UfroCareerScraper } from './ufro/ufro-career.scraper.js';
import { UmayorCareerScraper } from './umayor/umayor-career.scraper.js';
import { UstCareerScraper } from './ust/ust-career.scraper.js';

vi.mock('./demre/download.js', () => ({ download: vi.fn() }));
vi.mock('./demre/pdf-pages.js', () => ({ readPdfPages: vi.fn() }));
vi.mock('./http.js', () => ({ fetchHtml: vi.fn() }));

const fetched = vi.mocked(fetchHtml);

describe('fallas de los scrapers de fichas', () => {
  const withListing: [string, new (db: DrizzleDb) => { run(): Promise<number> }, string][] = [
    ['UFRO', UfroCareerScraper, pages.UFRO_LISTING],
    ['UCT', UctCareerScraper, pages.UCT_LISTING],
    ['U. Autónoma', UautonomaCareerScraper, pages.UAUTONOMA_LISTING],
    ['U. Mayor', UmayorCareerScraper, pages.UMAYOR_LISTING],
  ];

  it.each(withListing)('%s: registra la falla si cambió el listado o las fichas', async (_name, Scraper, listing) => {
    const cases: [(url: string) => string | null, string][] = [
      [() => null, 'HTTP 404'],
      [() => '<p>rediseño</p>', 'no tiene enlaces'],
      [() => (fetched.mock.calls.length === 1 ? listing : '<p>rediseño</p>'), 'Ninguna página'],
    ];
    for (const [respond, message] of cases) {
      fetched.mockReset().mockImplementation(async (url) => respond(url));
      const { db, argsOf } = fakeDb();

      await expect(new Scraper(db).run()).rejects.toThrow(message);
      expect(argsOf('values')![0]).toMatchObject({ target: 'careers', status: 'failure' });
    }
  });

  it.each([...withListing.map(([name, Scraper, listing]) => [name, Scraper, listing] as const), ['UST', UstCareerScraper, ''] as const])(
    '%s: exige que la oferta DEMRE haya creado antes la universidad',
    async (_name, Scraper, listing) => {
      const responses = Object.values(pages.PAGES);
      fetched.mockReset().mockImplementation(async (url) => pages.PAGES[url] ?? (responses.includes(listing) ? '<p></p>' : null));

      await expect(new Scraper(fakeDb([]).db).run()).rejects.toThrow('ejecuta antes el scraper de la oferta DEMRE');
    },
  );
});

describe('sincronización de las fichas', () => {
  const serve = () =>
    fetched.mockReset().mockImplementation(async (url) => {
      if (url.endsWith('/caida/')) throw new Error('HTTP 500');
      return pages.PAGES[url] ?? null;
    });
  const university = [{ id: 'u' }];
  const updated = [{ id: 'c' }];

  it.each([
    ['UFRO', UfroCareerScraper, [university, updated], 1, 'partial'],
    ['UFRO sin el código en la oferta', UfroCareerScraper, [university, []], 0, 'partial'],
    ['UCT', UctCareerScraper, [university, updated], 1, 'success'],
    ['UCT sin el código en la oferta', UctCareerScraper, [university, []], 0, 'success'],
    ['UAutónoma', UautonomaCareerScraper, [university, [{ id: 'c', name: 'Derecho' }]], 1, 'success'],
    ['UAutónoma sin coincidencia de nombre', UautonomaCareerScraper, [university, []], 0, 'success'],
    ['UMayor', UmayorCareerScraper, [university, [{ id: 'c', name: 'Odontologia' }]], 1, 'success'],
    ['UMayor sin coincidencia de nombre', UmayorCareerScraper, [university, []], 0, 'success'],
    ['UST', UstCareerScraper, [university, [{ id: 'c', name: 'Kinesiologia' }]], 1, 'success'],
    ['UST sin ficha publicada', UstCareerScraper, [university, [{ id: 'c', name: 'Arte' }]], 0, 'success'],
  ] as const)('%s', async (_caso, Scraper, results, expected, status) => {
    serve();
    const { db, calls, argsOf } = fakeDb(...results);

    expect(await new (Scraper as new (db: DrizzleDb) => { run(): Promise<number> })(db).run()).toBe(expected);
    expect(calls.at(-1)).toEqual(['insert', 'values']);
    expect(argsOf('values')![0]).toMatchObject({ status, itemsUpdated: expected });
  });

  it('UST y UMayor dejan la corrida como parcial si una ficha no responde', async () => {
    fetched.mockReset().mockImplementation(async (url) => {
      if (url === 'https://www.admisionmayor.cl/admision-temuco/carreras') return pages.UMAYOR_LISTING;
      throw new Error('HTTP 500');
    });
    const ust = fakeDb(university, [{ id: 'c', name: 'Kinesiologia' }]);

    expect(await new UstCareerScraper(ust.db).run()).toBe(0);
    expect(ust.argsOf('values')![0]).toMatchObject({ status: 'partial', errorMessage: 'UST: 1 páginas fallaron (Kinesiologia)' });
    await expect(new UmayorCareerScraper(fakeDb().db).run()).rejects.toThrow('Ninguna página');
  });
});

describe('DemreOfferScraper', () => {
  it('guarda las carreras con vacantes de las universidades conocidas', async () => {
    vi.mocked(download).mockResolvedValue(new Uint8Array());
    vi.mocked(readPdfPages).mockResolvedValue(pages.OFFER_PAGES);
    const names = ['UFRO', 'UCT', 'UAutónoma', 'UMayor', 'UST'];
    const { db, argsOf } = fakeDb([], names.map((name) => ({ id: name, name })));

    expect(await new DemreOfferScraper(db).run()).toBe(6);
    expect(argsOf('onConflictDoNothing')).toBeDefined();
  });

  it('falla si el PDF ya no produce carreras', async () => {
    vi.mocked(download).mockResolvedValue(new Uint8Array());
    vi.mocked(readPdfPages).mockResolvedValue([]);
    const { db, argsOf } = fakeDb();

    await expect(new DemreOfferScraper(db).run()).rejects.toThrow('no produjo ninguna carrera');
    expect(argsOf('values')![0]).toMatchObject({ status: 'failure' });
  });
});

describe('DemreCalendarScraper', () => {
  const calendar = (items: string) =>
    new TextEncoder().encode(`<section class="calendario-pagina"><h2>Año 2027</h2><ul>${items}</ul></section>`);

  it('falla si el calendario no produce ninguna fecha', async () => {
    vi.mocked(download).mockResolvedValue(calendar(''));

    await expect(new DemreCalendarScraper(fakeDb().db).run()).rejects.toThrow('no produjo ninguna fecha');
  });

  it('con fechas faltantes guarda las halladas como corrida parcial sin borrar las anteriores', async () => {
    vi.mocked(download).mockResolvedValue(
      calendar('<li><span class="port-mes">Jun</span><span class="port-dia">2</span><p>Se inicia etapa de inscripción PAES Regular</p></li>'),
    );
    const { db, calls, argsOf } = fakeDb([{ id: 'd1' }]);

    expect(await new DemreCalendarScraper(db).run()).toBe(1);
    expect(calls.flat()).not.toContain('delete');
    expect(argsOf('values')).toBeDefined();
  });
});

describe('ScraperRunner', () => {
  it('sigue con los demás si uno falla y no permite dos corridas a la vez', async () => {
    const ok = { run: vi.fn().mockResolvedValue(1) };
    const broken = { run: vi.fn().mockRejectedValue(new Error('caído')) };
    const others = [ok, ok, ok, ok, ok, ok] as never[];
    const runner = new (ScraperRunner as unknown as new (...scrapers: unknown[]) => ScraperRunner)(broken, ...others);

    const [first, second] = await Promise.all([runner.runAll(), runner.runAll()]);

    expect(first).toBe(1);
    expect(second).toBe(0);
    expect(ok.run).toHaveBeenCalledTimes(6);
  });
});
