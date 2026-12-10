import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { readFile } from 'node:fs/promises';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { paesDates, scrapeRuns } from '../../src/database/schema/index.js';
import { DEMRE_CALENDAR_URL } from '../../src/scraper/demre/demre-calendar.scraper.js';
import { download } from '../../src/scraper/demre/download.js';
import { DemreOfferScraper } from '../../src/scraper/demre/demre-offer.scraper.js';
import { ScraperRunner } from '../../src/scraper/scraper-runner.service.js';
import { UautonomaCareerScraper } from '../../src/scraper/uautonoma/uautonoma-career.scraper.js';
import { UctCareerScraper } from '../../src/scraper/uct/uct-career.scraper.js';
import { UfroCareerScraper } from '../../src/scraper/ufro/ufro-career.scraper.js';
import { UmayorCareerScraper } from '../../src/scraper/umayor/umayor-career.scraper.js';
import { UstCareerScraper } from '../../src/scraper/ust/ust-career.scraper.js';
import { closeTestApp, createTestApp } from '../support/app.js';
import { resetDatabase } from '../support/db.js';
import { openTestDb, type TestDb } from '../support/factories.js';
import { registerAndLogin } from '../support/session.js';

// Stub del cliente externo: ninguna prueba sale a internet; cada caso decide qué "responde" DEMRE.
vi.mock('../../src/scraper/demre/download.js', () => ({ download: vi.fn() }));

const downloadStub = vi.mocked(download);
const CALENDAR_FIXTURE = new URL('../fixtures/demre-calendario.html', import.meta.url);

/**
 * Integración 4: tarea programada (cron semanal) -> ScraperRunner -> DemreCalendarScraper
 * -> cliente HTTP de DEMRE (stub) -> PostgreSQL (paes_dates y bitácora scrape_runs) -> GET /paes-dates.
 */
describe('INT-4 Sincronización semanal del calendario DEMRE', () => {
  let app: INestApplication;
  let testDb: ReturnType<typeof openTestDb>;
  let db: TestDb;
  let runner: ScraperRunner;

  beforeAll(async () => {
    app = await createTestApp();
    testDb = openTestDb();
    db = testDb.db;
    runner = app.get(ScraperRunner);
  });

  beforeEach(async () => {
    await resetDatabase();
    downloadStub.mockReset();
    // Los demás scrapers del job semanal quedan fuera de esta integración: se aíslan con espías que no hacen nada.
    for (const other of [DemreOfferScraper, UfroCareerScraper, UctCareerScraper, UautonomaCareerScraper, UmayorCareerScraper, UstCareerScraper]) {
      vi.spyOn(app.get(other), 'run').mockResolvedValue(0);
    }
  });

  /** Dispara el mismo método que ejecuta el cron (runWeekly) y entrega cuántos scrapers fallaron. */
  async function runCronJob() {
    const runAll = vi.spyOn(runner, 'runAll');
    await runner.runWeekly();
    expect(runAll).toHaveBeenCalledTimes(1);
    return runAll.mock.results[0].value as Promise<number>;
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await testDb.close();
    await closeTestApp(app);
  });

  it('IT-08 el job semanal guarda las fechas de DEMRE, registra la corrida y la API las expone', async () => {
    const crons = [...app.get(SchedulerRegistry).getCronJobs().values()].map((job) => job.cronTime.source);
    expect(crons).toContain('0 3 * * 1');
    downloadStub.mockResolvedValue(new Uint8Array(await readFile(CALENDAR_FIXTURE)));

    const failures = await runCronJob();

    expect(failures).toBe(0);
    expect(downloadStub).toHaveBeenCalledWith(DEMRE_CALENDAR_URL);
    const dates = await db.select().from(paesDates);
    expect(dates).toHaveLength(11);
    expect(dates.find((d) => d.title === 'Comp. Lectora')).toMatchObject({ dateStart: '2027-11-29', sourceUrl: DEMRE_CALENDAR_URL });
    expect(dates.find((d) => d.title === 'Postulación a universidades')).toMatchObject({ dateStart: '2028-01-04', dateEnd: '2028-01-07' });

    const runs = await db.select().from(scrapeRuns);
    expect(runs).toEqual([expect.objectContaining({ target: 'paes_dates', status: 'success', itemsUpdated: 11, errorMessage: null })]);
    expect(runs[0].finishedAt!.getTime()).toBeGreaterThanOrEqual(runs[0].startedAt.getTime());

    const session = await registerAndLogin(app);
    const api = await request(app.getHttpServer()).get('/paes-dates').set('Authorization', `Bearer ${session.accessToken}`).expect(200);
    expect(api.body).toHaveLength(11);
    expect(api.body[0].title).toBe('Inicio inscripción PAES');
  });

  it('IT-09 si DEMRE responde HTTP 500 se registra la falla y se conservan las fechas anteriores', async () => {
    await db.insert(paesDates).values({
      phase: 'Rendición',
      title: 'Comp. Lectora',
      dateStart: '2026-11-30',
      dateEnd: '2026-11-30',
      dateLabel: '30 de noviembre de 2026',
      status: 'Finalizado',
      icon: '📖',
      sourceUrl: DEMRE_CALENDAR_URL,
    });
    downloadStub.mockRejectedValue(new Error('No se pudo descargar la oferta de DEMRE (HTTP 500)'));

    const failures = await runCronJob();

    expect(failures).toBe(1);
    const runs = await db.select().from(scrapeRuns);
    expect(runs).toEqual([
      expect.objectContaining({ target: 'paes_dates', status: 'failure', itemsUpdated: 0, errorMessage: 'No se pudo descargar la oferta de DEMRE (HTTP 500)' }),
    ]);
    const dates = await db.select().from(paesDates);
    expect(dates).toEqual([expect.objectContaining({ title: 'Comp. Lectora', dateStart: '2026-11-30' })]);
    // El resto del job sigue corriendo aunque DEMRE falle.
    expect(app.get(UstCareerScraper).run).toHaveBeenCalledTimes(1);
  });

  it('IT-10 si DEMRE no responde a tiempo se registra la falla por timeout sin tocar las fechas', async () => {
    downloadStub.mockRejectedValue(new Error('Tiempo de espera agotado al descargar desde DEMRE'));

    const failures = await runCronJob();

    expect(failures).toBe(1);
    const [run] = await db.select().from(scrapeRuns);
    expect(run).toMatchObject({ status: 'failure', errorMessage: 'Tiempo de espera agotado al descargar desde DEMRE' });
    expect(await db.select().from(paesDates)).toHaveLength(0);
  });
});
