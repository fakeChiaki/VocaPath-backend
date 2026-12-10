import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.interface.js';
import { SimulatorController } from './simulator.controller.js';
import type { SimulatorService } from './simulator.service.js';

describe('SimulatorController', () => {
  it('simula la postulación del usuario autenticado a la carrera indicada', async () => {
    const service = { simulate: vi.fn(async () => ({ status: 'success' })) };

    const result = await new SimulatorController(service as unknown as SimulatorService).simulate(
      { id: 'user-1' } as AuthenticatedUser,
      'career-1',
    );

    expect(service.simulate).toHaveBeenCalledWith('user-1', 'career-1');
    expect(result).toEqual({ status: 'success' });
  });
});
