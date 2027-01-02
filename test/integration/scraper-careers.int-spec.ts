import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { areas, careers, scrapeRuns, universities } from '../../src/database/schema/index.js';
import { DemreOfferScraper } from '../../src/scraper/demre/demre-offer.scraper.js';
import { download } from '../../src/scraper/demre/download.js';
import { readPdfPages } from '../../src/scraper/demre/pdf-pages.js';
import { fetchHtml } from '../../src/scraper/http.js';
import { UautonomaCareerScraper } from '../../src/scraper/uautonoma/uautonoma-career.scraper.js';
import { UctCareerScraper } from '../../src/scraper/uct/uct-career.scraper.js';
import { UfroCareerScraper } from '../../src/scraper/ufro/ufro-career.scraper.js';
import { UmayorCareerScraper } from '../../src/scraper/umayor/umayor-career.scraper.js';
import { UstCareerScraper } from '../../src/scraper/ust/ust-career.scraper.js';
import { OFFER_PAGES, PAGES } from '../fixtures/scraper-pages.js';
import { closeTestApp, createTestApp } from '../support/app.js';
import { resetDatabase } from '../support/db.js';
import { openTestDb } from '../support/factories.js';

vi.mock('../../src/scraper/demre/download.js', () => ({ download: vi.fn() }));
vi.mock('../../src/scraper/demre/pdf-pages.js', () => ({ readPdfPages: vi.fn() }));
vi.mock('../../src/scraper/http.js', () => ({ fetchHtml: vi.fn() }));

/** Integración: oferta DEMRE y fichas de cada universidad (fuentes externas simuladas) -> PostgreSQL. */
describe('Sincronización del catálogo de carreras', () => {
  let app: INestApplication;
  let testDb: ReturnType<typeof openTestDb>;

  beforeAll(async () => {
    app = await createTestApp();
    testDb = openTestDb();
  });

  afterAll(async () => {
    await testDb.close();
    await closeTestApp(app);
  });

  beforeEach(async () => {
    await resetDatabase();
    vi.mocked(download).mockResolvedValue(new Uint8Array());
    vi.mocked(readPdfPages).mockResolvedValue(OFFER_PAGES);
    vi.mocked(fetchHtml).mockImplementation(async (url) => {
      if (url.endsWith('/caida/')) throw new Error('HTTP 500');
      return PAGES[url] ?? null;
    });
    await testDb.db.insert(areas).values([
      { code: 'salud', label: 'Salud' },
      { code: 'derecho', label: 'Derecho' },
    ]);
  });

  const career = async (code: string) =>
    (await testDb.db.select().from(careers).where(eq(careers.externalCode, code)))[0]!;

  it('crea universidades y carreras desde la oferta DEMRE sin duplicarlas al repetir', async () => {
    const offer = app.get(DemreOfferScraper);

    expect(await offer.run()).toBe(6);
    expect(await offer.run()).toBe(6);

    expect(await testDb.db.select().from(universities)).toHaveLength(5);
    expect(await testDb.db.select().from(careers)).toHaveLength(6);
    expect(await career('17012')).toMatchObject({ name: 'Medicina', areaCode: 'salud', vacantes: 80 });
    expect(await career('17013')).toMatchObject({ areaCode: null, weights: expect.objectContaining({ historiaOCiencias: true }) });
  });

  it('completa cada carrera con la ficha de su universidad y deja la bitácora', async () => {
    await app.get(DemreOfferScraper).run();
    await testDb.db.delete(scrapeRuns);

    for (const Scraper of [UfroCareerScraper, UctCareerScraper, UautonomaCareerScraper, UmayorCareerScraper, UstCareerScraper]) {
      expect(await app.get(Scraper).run()).toBe(1);
    }

    expect(await career('17012')).toMatchObject({ title: 'Médico Cirujano', cutoffScore: 882.3, firstSelectedScore: 950.5 });
    expect(await career('18001')).toMatchObject({ title: 'Enfermero', duration: '10 semestres' });
    expect(await career('19001')).toMatchObject({ title: 'Abogado', cutoffScore: 510.4 });
    expect(await career('20001')).toMatchObject({ title: 'Cirujano Dentista', regimen: 'Diurno' });
    expect(await career('21001')).toMatchObject({ title: 'Kinesiólogo', regimen: 'Diurna' });
    const runs = await testDb.db.select().from(scrapeRuns);
    expect(runs.map((r) => r.status).sort()).toEqual(['partial', 'success', 'success', 'success', 'success']);
    expect(runs.find((r) => r.status === 'partial')!.errorMessage).toBe('UFRO: 1 páginas fallaron (caida)');
  });
});
