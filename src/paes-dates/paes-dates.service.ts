import { Inject, Injectable } from '@nestjs/common';
import { asc } from 'drizzle-orm';
import { DRIZZLE_CLIENT } from '../database/database.constants.js';
import type { DrizzleDb } from '../database/database.types.js';
import { paesDates } from '../database/schema/index.js';
import { dateStatus } from '../scraper/demre/demre-calendar.parser.js';

@Injectable()
export class PaesDatesService {
  constructor(@Inject(DRIZZLE_CLIENT) private readonly db: DrizzleDb) {}

  /** El estado guardado envejece entre corridas semanales del scraper: se recalcula al consultar. */
  async findAll() {
    const rows = await this.db.select().from(paesDates).orderBy(asc(paesDates.dateStart));
    const today = new Date().toISOString().slice(0, 10);
    return rows.map((row) =>
      row.dateStart && row.dateEnd ? { ...row, status: dateStatus(row.dateStart, row.dateEnd, today) } : row,
    );
  }
}
