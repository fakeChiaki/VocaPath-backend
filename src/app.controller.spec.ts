import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AppController } from './app.controller.js';
import type { DrizzleDb } from './database/database.types.js';

describe('AppController: GET /health', () => {
  const execute = vi.fn();
  const controller = new AppController({ execute } as unknown as DrizzleDb);

  it('responde ok cuando la base de datos contesta', async () => {
    execute.mockResolvedValueOnce([]);

    await expect(controller.health()).resolves.toEqual({ status: 'ok' });
  });

  it('responde 503 cuando la base de datos no contesta', async () => {
    execute.mockRejectedValueOnce(new Error('sin conexión'));

    await expect(controller.health()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
