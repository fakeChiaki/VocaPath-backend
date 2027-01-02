import { describe, expect, it } from 'vitest';
import * as pages from '../../test/fixtures/scraper-pages.js';
import { areaFor } from './area.js';
import { parseDemreOffer } from './demre/demre-offer.parser.js';
import { httpUrl } from './schemas.js';
import { summarize, titleCase } from './text.js';
import { parseUautonomaCareerPage, parseUautonomaListing } from './uautonoma/uautonoma-career.parser.js';
import { parseUctCareerPage, parseUctListing } from './uct/uct-career.parser.js';
import { parseUfroCareerPage } from './ufro/ufro-career.parser.js';
import { parseUmayorCareerPage, parseUmayorListing } from './umayor/umayor-career.parser.js';
import { parseUstCareerPage, ustCareerUrl } from './ust/ust-career.parser.js';

const URL_FICHA = 'https://example.test/carreras/ficha';

describe('parser de la oferta DEMRE', () => {
  it('extrae solo las carreras de Temuco de las universidades objetivo', () => {
    const rows = parseDemreOffer(pages.OFFER_PAGES);

    expect(rows.map((r) => r.code)).toEqual(['17012', '17013', '17014', '18001', '19001', '20001', '21001']);
    expect(rows[0]).toEqual({
      university: 'ufro',
      code: '17012',
      name: 'MEDICINA',
      place: 'TEMUCO',
      weights: { nem: 10, ranking: 20, lectora: 15, matematica: 25, matematica2: 0, historia: 0, ciencias: 30 },
      historiaOCiencias: false,
      vacantes: 80,
    });
    expect(rows[1]).toMatchObject({ historiaOCiencias: true });
    expect(rows[2]!.vacantes).toBeNull();
  });

  it('una página sin título continúa la universidad anterior y una sin códigos no aporta filas', () => {
    const rows = parseDemreOffer([
      pages.offerPage('UNIVERSIDAD MAYOR', []),
      pages.offerPage(null, [{ code: '20002', name: 'DERECHO' }]),
    ]);

    expect(rows.map((r) => [r.university, r.code])).toEqual([['umayor', '20002']]);
  });

  it('avisa si la tabla cambió de encabezados', () => {
    const page = pages.offerPage('UNIVERSIDAD MAYOR', [{ code: '20002', name: 'DERECHO' }]);
    page.items = page.items.filter((i) => i.str !== 'NEM');

    expect(() => parseDemreOffer([page])).toThrow('Encabezados no encontrados en la tabla de DEMRE: nem');
  });
});

describe('parsers de fichas de carreras', () => {
  it('UFRO: códigos, textos, puntajes y malla', () => {
    expect(parseUfroCareerPage(pages.UFRO_PAGE, URL_FICHA)).toEqual({
      url: URL_FICHA,
      codes: ['17012'],
      title: 'Médico Cirujano',
      degree: 'Licenciado en Medicina',
      duration: '14 semestres',
      regimen: 'Diurno, Semestral',
      firstSelectedScore: 950.5,
      cutoffScore: 882.3,
      curriculumUrl: 'https://admision.ufro.cl/malla.pdf',
      profile: 'Forma médicos cirujanos para la región.',
    });
    expect(parseUfroCareerPage('<p>Noticia</p>', URL_FICHA)).toBeNull();
  });

  it('UCT: listado sin páginas institucionales y ficha', () => {
    expect(parseUctListing(pages.UCT_LISTING)).toEqual(['https://admision.uct.cl/enfermeria/']);
    expect(parseUctCareerPage(pages.UCT_PAGE, URL_FICHA)).toEqual([
      expect.objectContaining({ code: '18001', title: 'Enfermero', duration: '10 semestres', profile: 'Enfermería con sello social.' }),
    ]);
    expect(parseUctCareerPage('<div><strong>Código DEMRE</strong><span>sin código</span></div>', URL_FICHA)).toEqual([]);
  });

  it('UAutónoma: solo carreras diurnas y la sede Temuco', () => {
    expect(parseUautonomaListing(pages.UAUTONOMA_LISTING)).toEqual(['https://admision.uautonoma.cl/carreras/derecho/']);
    expect(parseUautonomaCareerPage(pages.UAUTONOMA_PAGE, URL_FICHA)).toMatchObject({
      name: 'Derecho',
      title: 'Abogado',
      regimen: 'Diurna',
      firstSelectedScore: 850.2,
      cutoffScore: 510.4,
      curriculumUrl: 'https://example.test/docs/malla-derecho.pdf',
      profile: expect.stringContaining('forma abogados'),
    });
    expect(parseUautonomaCareerPage('<h1>Carrera de Derecho</h1>', URL_FICHA)).toBeNull();
    expect(parseUautonomaCareerPage('<button class="nav-link" data-bs-target="#t">Temuco</button>', URL_FICHA)).toBeNull();
  });

  it('UMayor: listado de Temuco y ficha', () => {
    expect(parseUmayorListing(pages.UMAYOR_LISTING)).toEqual(['https://www.umayor.cl/um/carreras/odontologia-temuco']);
    expect(parseUmayorCareerPage(pages.UMAYOR_PAGE, URL_FICHA)).toMatchObject({
      name: 'Odontología',
      title: 'Cirujano Dentista',
      duration: '12 semestres',
      curriculumUrl: 'https://example.test/um/mallas/odontologia.pdf',
      profile: 'Odontología con práctica temprana.',
    });
    expect(parseUmayorCareerPage('<h1>Odontología</h1>', URL_FICHA)).toBeNull();
  });

  it('UST: construye la URL y descarta fichas de otra sede o incompletas', () => {
    expect(ustCareerUrl('Pedagogía en Educación Básica')).toBe('https://www.ust.cl/carreras/pedagogia-en-educacion-basica/');
    expect(parseUstCareerPage(pages.UST_PAGE, URL_FICHA)).toMatchObject({ title: 'Kinesiólogo', regimen: 'Diurna' });
    expect(parseUstCareerPage('<h1>Otra sede</h1>', URL_FICHA)).toBeNull();
    expect(parseUstCareerPage('<a class="sede-link" title="Ver sede Temuco">T</a>', URL_FICHA)).toBeNull();
  });
});

describe('utilidades del scraper', () => {
  it('asigna el área por el nombre de la carrera', () => {
    expect(areaFor('Pedagogía en Matemática')).toBe('educacion');
    expect(areaFor('Ingeniería Comercial')).toBe('negocios');
    expect(areaFor('Astronomía')).toBeNull();
  });

  it('capitaliza sin tocar los conectores', () => {
    expect(titleCase('INGENIERÍA DE LA CONSTRUCCIÓN')).toBe('Ingeniería de la Construcción');
  });

  it('resume sin cortar a media frase cuando puede', () => {
    const long = `${'Una frase larga sobre la carrera. '.repeat(20)}`;

    expect(summarize(long, 200)!.endsWith('carrera.')).toBe(true);
    expect(summarize('a'.repeat(500), 100)).toBe(`${'a'.repeat(100)}…`);
    expect(summarize('Perfil con, coma final,')).toBe('Perfil con, coma final.');
    expect(summarize('Sin punto')).toBe('Sin punto.');
    expect(summarize(null)).toBeNull();
  });

  it('solo acepta URLs http o https', () => {
    expect(httpUrl.safeParse('https://example.test/a.pdf').success).toBe(true);
    expect(httpUrl.safeParse('javascript:alert(1)').success).toBe(false);
  });
});
