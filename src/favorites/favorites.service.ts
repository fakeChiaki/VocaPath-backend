import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { CareersService } from '../careers/careers.service.js';
import { DRIZZLE_CLIENT } from '../database/database.constants.js';
import type { DrizzleDb } from '../database/database.types.js';
import { userFavorites } from '../database/schema/index.js';

const MAX_FAVORITES = 10;

@Injectable()
export class FavoritesService {
  constructor(
    @Inject(DRIZZLE_CLIENT) private readonly db: DrizzleDb,
    private readonly careersService: CareersService,
  ) {}

  async findAll(userId: string) {
    const favorites = await this.db
      .select({ careerId: userFavorites.careerId })
      .from(userFavorites)
      .where(eq(userFavorites.userId, userId));

    return this.careersService.findByIds(favorites.map((f) => f.careerId));
  }

  async add(userId: string, careerId: string) {
    await this.careersService.findById(careerId);

    // shortcut: dos altas simultáneas pueden superar el límite; bloquear por usuario si llega a importar.
    const favorites = await this.db
      .select({ careerId: userFavorites.careerId })
      .from(userFavorites)
      .where(eq(userFavorites.userId, userId));
    if (favorites.length >= MAX_FAVORITES && !favorites.some((f) => f.careerId === careerId)) {
      throw new ConflictException(`Puedes marcar como máximo ${MAX_FAVORITES} carreras favoritas`);
    }

    await this.db.insert(userFavorites).values({ userId, careerId }).onConflictDoNothing();
  }

  async remove(userId: string, careerId: string) {
    await this.db
      .delete(userFavorites)
      .where(and(eq(userFavorites.userId, userId), eq(userFavorites.careerId, careerId)));
  }
}
