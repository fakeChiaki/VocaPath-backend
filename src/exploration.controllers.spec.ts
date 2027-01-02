import { describe, expect, it, vi } from 'vitest';
import { PaesDatesController } from './paes-dates/paes-dates.controller.js';
import type { PaesDatesService } from './paes-dates/paes-dates.service.js';
import { UniversitiesController } from './universities/universities.controller.js';
import type { UniversitiesService } from './universities/universities.service.js';
import { VocationalTestsController } from './vocational-tests/vocational-tests.controller.js';
import type { VocationalTestsService } from './vocational-tests/vocational-tests.service.js';

describe('controladores de exploración y test vocacional', () => {
  it('fechas PAES y universidades delegan en su servicio', () => {
    const dates = { findAll: vi.fn().mockReturnValue('fechas') };
    const universities = { findAll: vi.fn().mockReturnValue('todas'), findById: vi.fn().mockReturnValue('una') };
    const controller = new UniversitiesController(universities as unknown as UniversitiesService);

    expect(new PaesDatesController(dates as unknown as PaesDatesService).findAll()).toBe('fechas');
    expect(controller.findAll()).toBe('todas');
    expect(controller.findOne('u1')).toBe('una');
    expect(universities.findById).toHaveBeenCalledWith('u1');
  });

  it('el test vocacional usa siempre el usuario de la sesión', () => {
    const service = { getQuestions: vi.fn(), submitAttempt: vi.fn(), findAttempts: vi.fn() };
    const controller = new VocationalTestsController(service as unknown as VocationalTestsService);
    const user = { id: 'u1', email: 'a@test.com' };
    const answers = [{ questionId: 'q', optionId: 'o' }];

    controller.getQuestions();
    controller.submitAttempt(user, { answers });
    controller.findAttempts(user);

    expect(service.getQuestions).toHaveBeenCalled();
    expect(service.submitAttempt).toHaveBeenCalledWith('u1', answers);
    expect(service.findAttempts).toHaveBeenCalledWith('u1');
  });
});
