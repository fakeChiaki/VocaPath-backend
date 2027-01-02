import { describe, expect, it, vi } from 'vitest';
import type { CareersService } from '../careers/careers.service.js';
import { fakeDb } from '../../test/support/fake-db.js';
import { VocationalTestsService } from './vocational-tests.service.js';

const questions = [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }];
const option = (id: string, questionId: string, areaCode: string) => ({ id, questionId, areaCode });
const answer = (questionId: string, optionId: string) => ({ questionId, optionId });

function service(...results: unknown[]) {
  const findByAreaCodes = vi.fn().mockResolvedValue([{ id: 'c1' }]);
  const { db } = fakeDb(...results);
  return { findByAreaCodes, service: new VocationalTestsService(db, { findByAreaCodes } as unknown as CareersService) };
}

describe('VocationalTestsService', () => {
  it('entrega las opciones de cada pregunta sin revelar su área', async () => {
    const { service: sut } = service(
      [{ id: 'q1', text: '¿Qué prefieres?' }],
      [{ id: 'o1', questionId: 'q1', label: 'Programar', position: 1 }, { id: 'o9', questionId: 'otra', label: 'x', position: 1 }],
    );

    expect(await sut.getQuestions()).toEqual([{ id: 'q1', text: '¿Qué prefieres?', options: [{ id: 'o1', label: 'Programar' }] }]);
  });

  it('suma la afinidad por área y recomienda todas las áreas empatadas', async () => {
    const createdAt = new Date('2027-01-01T00:00:00Z');
    const { service: sut, findByAreaCodes } = service(
      questions,
      [option('a', 'q1', 'salud'), option('b', 'q2', 'derecho'), option('c', 'q3', 'salud')],
      [{ id: 't1', createdAt }],
      [],
    );

    const result = await sut.submitAttempt('u1', [answer('q1', 'a'), answer('q2', 'b'), answer('q3', 'c')]);

    expect(result).toMatchObject({ attemptId: 't1', createdAt, affinity: { salud: 2, derecho: 1 }, topAreas: ['salud'] });
    expect(findByAreaCodes).toHaveBeenCalledWith(['salud']);
  });

  it.each([
    ['falta una respuesta', [answer('q1', 'a'), answer('q2', 'b')]],
    ['se repite una pregunta', [answer('q1', 'a'), answer('q1', 'a'), answer('q2', 'b')]],
    ['la pregunta no existe', [answer('q1', 'a'), answer('q2', 'b'), answer('zz', 'c')]],
    ['sobra una respuesta', [answer('q1', 'a'), answer('q2', 'b'), answer('q3', 'c'), answer('q1', 'a')]],
  ])('rechaza el intento si %s', async (_caso, answers) => {
    const { service: sut } = service(questions);

    await expect(sut.submitAttempt('u1', answers)).rejects.toThrow('no coinciden con el banco');
  });

  it.each([
    ['es de otra pregunta', 'b'],
    ['no existe', 'zz'],
  ])('rechaza una opción que %s', async (_caso, optionId) => {
    const { service: sut } = service(questions, [option('a', 'q1', 'salud'), option('b', 'q2', 'salud'), option('c', 'q3', 'salud')]);

    await expect(sut.submitAttempt('u1', [answer('q1', optionId), answer('q2', 'b'), answer('q3', 'c')])).rejects.toThrow(
      'Una de las opciones no corresponde a la pregunta indicada',
    );
  });

  it('reconstruye el historial con las recomendaciones de cada intento', async () => {
    const { service: sut, findByAreaCodes } = service([
      { id: 't2', createdAt: new Date(), affinity: { salud: 2, derecho: 2 } },
      { id: 't1', createdAt: new Date(), affinity: { arte: 4, social: 1 } },
    ]);

    const history = await sut.findAttempts('u1');

    expect(history.map((h) => h.topAreas)).toEqual([['salud', 'derecho'], ['arte']]);
    expect(findByAreaCodes).toHaveBeenCalledTimes(2);
  });
});
