import { describe, expect, it } from 'vitest';
import { normalizeCareerName } from './uautonoma-career.parser.js';

describe('normalizeCareerName', () => {
  it('quita acentos, asteriscos y el sufijo entre paréntesis para poder comparar nombres', () => {
    expect(normalizeCareerName('Administración Pública (Doble Grado)')).toBe('administracion publica');
    expect(normalizeCareerName('Pedagogía en Educación Básica*')).toBe('pedagogia en educacion basica');
    expect(normalizeCareerName('  Ingeniería   Civil  ')).toBe('ingenieria civil');
  });

  it('no se degrada con paréntesis sin cerrar', () => {
    expect(normalizeCareerName('Carrera (' + '('.repeat(5000))).toBe('carrera');
  });
});
