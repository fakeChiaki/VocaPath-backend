import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { CareersService } from '../careers/careers.service.js';
import { DRIZZLE_CLIENT } from '../database/database.constants.js';
import type { DrizzleDb } from '../database/database.types.js';
import { userFavorites, users } from '../database/schema/index.js';

const MAX_FAVORITES = 10;

@Injectable()
export class FavoritesService {
  constructor(
    @Inject(DRIZZLE_CLIENT) private readonly db: DrizzleDb,
    private readonly careersService: CareersService,
  ) {}

  async findAll(userId: string) {
    const favoriteIds = await this.findIds(userId);

    return this.careersService.findByIds(favoriteIds);
  }

  async add(userId: string, careerId: string) {
    await this.careersService.findById(careerId);

    await this.db.transaction(async (tx) => {
      // El bloqueo de la fila del usuario serializa sus altas: sin él, peticiones simultáneas superan el límite.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');

      const rows = await tx
        .select({ careerId: userFavorites.careerId })
        .from(userFavorites)
        .where(eq(userFavorites.userId, userId));
      if (rows.length >= MAX_FAVORITES && !rows.some((row) => row.careerId === careerId)) {
        throw new ConflictException(`Puedes marcar como máximo ${MAX_FAVORITES} carreras favoritas`);
      }

      await tx.insert(userFavorites).values({ userId, careerId }).onConflictDoNothing();
    });
  }

  async remove(userId: string, careerId: string) {
    await this.db
      .delete(userFavorites)
      .where(and(eq(userFavorites.userId, userId), eq(userFavorites.careerId, careerId)));
  }

  private async findIds(userId: string) {
    const rows = await this.db
      .select({ careerId: userFavorites.careerId })
      .from(userFavorites)
      .where(eq(userFavorites.userId, userId));
    return rows.map((row) => row.careerId);
  }
}
