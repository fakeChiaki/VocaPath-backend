import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../test/support/fake-db.js';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.interface.js';
import type { ScoresService } from '../scores/scores.service.js';
import type { SubmitAttemptDto } from './dto/submit-attempt.dto.js';
import { PaesTestsController } from './paes-tests.controller.js';
import { PaesTestsService } from './paes-tests.service.js';

const question = (id: string, correctIndex = 0) => ({ id, text: `Pregunta ${id}`, options: ['A', 'B', 'C', 'D'], correctIndex });
const bank = [question('q1'), question('q2'), question('q3'), question('q4')];

const scores = () => ({ upsertFromAttempt: vi.fn(async () => undefined) });
const build = (...results: unknown[]) => {
  const database = fakeDb(...results);
  const scoresService = scores();
  return { service: new PaesTestsService(database.db, scoresService as unknown as ScoresService), scoresService, database };
};

const dto = (selected: number[], overrides: Partial<SubmitAttemptDto> = {}) =>
  ({
    subject: 'lectora',
    mencion: 'ninguna',
    answers: selected.map((selectedIndex, i) => ({ questionId: `q${i + 1}`, selectedIndex })),
    ...overrides,
  }) as SubmitAttemptDto;

describe('PaesTestsService.getQuestions', () => {
  it('entrega las preguntas sin revelar la alternativa correcta', async () => {
    const { service } = build(bank);

    const questions = await service.getQuestions('lectora', 'ninguna');

    expect(questions).toHaveLength(4);
    expect(questions[0]).toEqual({ id: 'q1', text: 'Pregunta q1', options: ['A', 'B', 'C', 'D'] });
  });

  it('exige una mención para Ciencias', async () => {
    await expect(build().service.getQuestions('ciencias', 'ninguna')).rejects.toThrow('Debes indicar una mención para Ciencias');
  });

  it('rechaza una mención en una materia que no es Ciencias', async () => {
    await expect(build().service.getQuestions('lectora', 'biologia')).rejects.toThrow('La mención solo aplica para la materia Ciencias');
  });

  it('entrega las preguntas de Ciencias con su mención', async () => {
    expect(await build(bank).service.getQuestions('ciencias', 'biologia')).toHaveLength(4);
  });

  it('responde 404 si la materia no tiene preguntas', async () => {
    await expect(build([]).service.getQuestions('lectora', 'ninguna')).rejects.toThrow(NotFoundException);
  });
});

describe('PaesTestsService.submitAttempt', () => {
  it('califica con 450 + 550 × (correctas / total) y registra el puntaje del estudiante', async () => {
    const { service, scoresService } = build(bank, [], [{ id: 'attempt-1' }], []);

    const result = await service.submitAttempt('user-1', dto([0, 1, 1, 1]));

    expect(result).toMatchObject({ attemptId: 'attempt-1', score: 588, correctCount: 1, totalCount: 4 });
    expect(result.review).toHaveLength(4);
    expect(result.review[0]).toMatchObject({ questionId: 'q1', correctIndex: 0, selectedIndex: 0 });
    expect(scoresService.upsertFromAttempt).toHaveBeenCalledWith('user-1', 'lectora', 588, 'attempt-1');
  });

  it('otorga 450 sin aciertos y 1000 con todas correctas', async () => {
    const none = await build(bank, [], [{ id: 'a' }], []).service.submitAttempt('user-1', dto([1, 1, 1, 1]));
    const all = await build(bank, [], [{ id: 'a' }], []).service.submitAttempt('user-1', dto([0, 0, 0, 0]));

    expect([none.score, all.score]).toEqual([450, 1000]);
  });

  it('rechaza respuestas que no cubren exactamente el banco de preguntas', async () => {
    const { service, scoresService } = build(bank);

    await expect(service.submitAttempt('user-1', dto([0, 0, 0]))).rejects.toThrow(BadRequestException);
    expect(scoresService.upsertFromAttempt).not.toHaveBeenCalled();
  });

  it('rechaza respuestas con una pregunta repetida o ajena', async () => {
    const repeated = dto([0, 0, 0, 0]);
    repeated.answers[3]!.questionId = 'q1';
    const foreign = dto([0, 0, 0, 0]);
    foreign.answers[3]!.questionId = 'otra';

    await expect(build(bank).service.submitAttempt('user-1', repeated)).rejects.toThrow(BadRequestException);
    await expect(build(bank).service.submitAttempt('user-1', foreign)).rejects.toThrow(BadRequestException);
  });

  it('rechaza una respuesta de más aunque cubra todas las preguntas', async () => {
    const extra = dto([0, 0, 0, 0, 0]);
    extra.answers[4]!.questionId = 'q1';

    await expect(build(bank).service.submitAttempt('user-1', extra)).rejects.toThrow('no coinciden con el banco');
  });

  it('rechaza una alternativa que la pregunta no tiene, sin guardar el intento', async () => {
    const { service, database } = build(bank, [], [{ id: 'attempt-1' }], []);

    await expect(service.submitAttempt('user-1', dto([4, 0, 0, 0]))).rejects.toThrow('La alternativa seleccionada no existe');
    expect(database.calls.map((c) => c[0])).toEqual(['select']);
  });

  it('reemplaza el intento anterior de la misma materia antes de guardar el nuevo', async () => {
    const { service, database } = build(bank, [], [{ id: 'attempt-2' }], []);

    await service.submitAttempt('user-1', dto([0, 0, 0, 0]));

    expect(database.calls.map((c) => c[0])).toEqual(['select', 'delete', 'insert', 'insert']);
  });
});

describe('PaesTestsService.getAttemptReview', () => {
  it('responde 404 si el estudiante no rindió la prueba', async () => {
    await expect(build([]).service.getAttemptReview('user-1', 'lectora', 'ninguna')).rejects.toThrow(NotFoundException);
  });

  it('reconstruye la revisión con las alternativas correctas y las elegidas', async () => {
    const attempt = { id: 'attempt-1', score: 588, correctCount: 1, totalCount: 4, createdAt: new Date() };
    const answers = [{ questionId: 'q1', selectedIndex: 0 }, { questionId: 'q2', selectedIndex: 3 }];
    const { service } = build([attempt], answers, [question('q1'), question('q2')]);

    const review = await service.getAttemptReview('user-1', 'lectora', 'ninguna');

    expect(review).toMatchObject({ attemptId: 'attempt-1', score: 588, correctCount: 1, totalCount: 4 });
    expect(review.review).toEqual([
      expect.objectContaining({ questionId: 'q1', correctIndex: 0, selectedIndex: 0 }),
      expect.objectContaining({ questionId: 'q2', correctIndex: 0, selectedIndex: 3 }),
    ]);
  });
});

describe('PaesTestsController', () => {
  const user = { id: 'user-1' } as AuthenticatedUser;
  const service = { getQuestions: vi.fn(async () => []), submitAttempt: vi.fn(async () => ({})), getAttemptReview: vi.fn(async () => ({})) };
  const controller = new PaesTestsController(service as unknown as PaesTestsService);

  it('getQuestions valida materia y mención, y asume "ninguna" si no se indica', async () => {
    await controller.getQuestions('lectora');
    await controller.getQuestions('ciencias', 'fisica');

    expect(service.getQuestions).toHaveBeenNthCalledWith(1, 'lectora', 'ninguna');
    expect(service.getQuestions).toHaveBeenNthCalledWith(2, 'ciencias', 'fisica');
  });

  it('rechaza materias y menciones inexistentes', () => {
    expect(() => controller.getQuestions('historia-del-arte')).toThrow(BadRequestException);
    expect(() => controller.getQuestions('ciencias', 'astronomia')).toThrow(BadRequestException);
    expect(() => controller.getAttemptReview(user, 'otra')).toThrow(BadRequestException);
  });

  it('submitAttempt y getAttemptReview delegan con el id del usuario', async () => {
    await controller.submitAttempt(user, dto([0]));
    await controller.getAttemptReview(user, 'lectora');

    expect(service.submitAttempt).toHaveBeenCalledWith('user-1', expect.objectContaining({ subject: 'lectora' }));
    expect(service.getAttemptReview).toHaveBeenCalledWith('user-1', 'lectora', 'ninguna');
  });
});
