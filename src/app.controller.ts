import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { Public } from './auth/decorators/public.decorator.js';
import { DRIZZLE_CLIENT } from './database/database.constants.js';
import type { DrizzleDb } from './database/database.types.js';

/* v8 ignore start -- rama de metadatos del compilador */
@Controller()
/* v8 ignore stop */
export class AppController {
  constructor(@Inject(DRIZZLE_CLIENT) private readonly db: DrizzleDb) {}

  @Public()
  @Get('health')
  async health() {
    try {
      await this.db.execute(sql`select 1`);
    } catch {
      throw new ServiceUnavailableException('Base de datos no disponible');
    }
    return { status: 'ok' };
  }
}
