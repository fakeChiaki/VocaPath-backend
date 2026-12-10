import type { Logger } from '@nestjs/common';
import type { DrizzleDb } from '../database/database.types.js';
import { scrapeRuns } from '../database/schema/index.js';

interface ScrapeResult {
  itemsUpdated: number;
  failures: string[];
}

/** Ejecuta el trabajo de un scraper de fichas de carreras y deja constancia del resultado en `scrape_runs`. */
export async function recordScrapeRun(db: DrizzleDb, logger: Logger, label: string, work: () => Promise<ScrapeResult>) {
  const startedAt = new Date();
  try {
    const { itemsUpdated, failures } = await work();
    await db.insert(scrapeRuns).values({
      target: 'careers',
      status: failures.length > 0 ? 'partial' : 'success',
      startedAt,
      finishedAt: new Date(),
      itemsUpdated,
      errorMessage: failures.length > 0 ? `${label}: ${failures.length} páginas fallaron (${failures.slice(0, 3).join(', ')})` : null,
    });
    logger.log(`Fichas ${label} sincronizadas: ${itemsUpdated} carreras actualizadas, ${failures.length} páginas con error`);
    return itemsUpdated;
  } catch (error) {
    await db.insert(scrapeRuns).values({
      target: 'careers',
      status: 'failure',
      startedAt,
      finishedAt: new Date(),
      errorMessage: `${label}: ${error instanceof Error ? error.message : String(error)}`,
    });
    throw error;
  }
}
