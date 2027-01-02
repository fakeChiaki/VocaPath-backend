import type { PdfItem, PdfPage } from '../../src/scraper/demre/pdf-pages.js';

// Copias reducidas de la estructura que leen los parsers; ninguna prueba sale a internet.

const COLUMNS = { place: 250, nem: 320, ranking: 360, lectora: 400, matematica: 440, historia: 480, ciencias: 530, matematica2: 580, vacantes: 630 };

const at = (str: string, x: number, y: number): PdfItem => ({ str, x, y });

export interface OfferRow {
  code: string;
  name: string;
  place?: string;
  vacantes?: string;
  historiaOCiencias?: boolean;
}

/** Página del PDF de oferta DEMRE: título de la universidad, encabezados y una fila por carrera. */
export function offerPage(title: string | null, rows: OfferRow[]): PdfPage {
  const header = [
    at('LUGAR', COLUMNS.place, 150),
    at('NEM', COLUMNS.nem, 150),
    at('RANKING', COLUMNS.ranking, 150),
    at('COMPETENCIA', COLUMNS.lectora, 150),
    at('COMPETENCIA', COLUMNS.matematica, 150),
    at('HISTORIA', COLUMNS.historia, 150),
    at('CIENCIAS', COLUMNS.ciencias, 150),
    at('COMPETENCIA', COLUMNS.matematica2, 150),
    at('REGULAR', COLUMNS.vacantes, 150),
  ];
  const body = rows.flatMap((row, i) => {
    const y = 200 + i * 40;
    return [
      at(row.code, 40, y),
      at(row.name, 80, y),
      at(row.place ?? 'TEMUCO', COLUMNS.place, y),
      at('10', COLUMNS.nem, y),
      at('20', COLUMNS.ranking, y),
      at('15', COLUMNS.lectora, y),
      at('25', COLUMNS.matematica, y),
      at(row.historiaOCiencias ? '30' : '-', COLUMNS.historia, y),
      ...(row.historiaOCiencias ? [at('o', 505, y)] : []),
      at('30', COLUMNS.ciencias, y),
      at('-', COLUMNS.matematica2, y),
      at(row.vacantes ?? '80', COLUMNS.vacantes, y),
    ];
  });
  return { items: [...(title ? [at(title, 100, 40)] : []), at('7', 500, 20), ...header, ...body] };
}

export const OFFER_PAGES: PdfPage[] = [
  offerPage('UNIVERSIDAD DE LA FRONTERA', [
    { code: '17012', name: 'MEDICINA (1)' },
    { code: '17013', name: 'ASTRONOMIA', historiaOCiencias: true },
    { code: '17014', name: 'OBSTETRICIA', vacantes: '-' },
    { code: '17015', name: 'ENFERMERIA', place: 'PUCON' },
  ]),
  offerPage('UNIVERSIDAD CATOLICA DE TEMUCO', [{ code: '18001', name: 'ENFERMERIA' }]),
  offerPage('UNIVERSIDAD AUTONOMA DE CHILE', [{ code: '19001', name: 'DERECHO' }]),
  offerPage('UNIVERSIDAD MAYOR', [{ code: '20001', name: 'ODONTOLOGIA' }]),
  offerPage('UNIVERSIDAD SANTO TOMAS', [{ code: '21001', name: 'KINESIOLOGIA' }]),
  offerPage('UNIVERSIDAD DE CHILE', [{ code: '11001', name: 'DERECHO' }]),
];

export const UFRO_LISTING = `
  <a href="https://admision.ufro.cl/medicina/">Medicina</a>
  <a href="https://admision.ufro.cl/caida/">Caída</a>
  <a href="https://admision.ufro.cl/carreras-temuco/">Listado</a>
  <a href="https://otro.test/x">Externo</a>`;

export const UFRO_PAGE = `
  <meta name="description" content="Forma médicos cirujanos para la región.">
  <table>
    <tr><td>Código DEMRE</td><td>Título</td><td>Grado</td><td>Duración</td><td>Régimen</td></tr>
    <tr><td>17012</td><td>MÉDICO CIRUJANO</td><td>LICENCIADO EN MEDICINA</td><td>14 SEMESTRES</td><td>DIURNO, SEMESTRAL</td></tr>
  </table>
  <table>
    <tr><td>Puntaje primera selección</td><td>Puntaje última selección</td></tr>
    <tr><td>950,5</td><td>882,3</td></tr>
  </table>
  <a href="https://admision.ufro.cl/malla.pdf">Malla curricular</a>`;

export const UCT_LISTING = `
  <a href="https://admision.uct.cl/enfermeria/">Enfermería</a>
  <a href="https://admision.uct.cl/contacto/">Contacto</a>`;

export const UCT_PAGE = `
  <div class="elementor-accordion-item">
    <a class="elementor-accordion-title">Identidad de la carrera</a>
    <div class="elementor-tab-content"><p>Enfermería con sello social.</p></div>
  </div>
  <div>
    <strong>Código DEMRE</strong><span>18001</span>
    <strong>Título profesional</strong><span>ENFERMERO</span>
    <strong>Grado académico</strong><span>LICENCIADO EN ENFERMERÍA</span>
    <strong>Duración</strong><span>10 SEMESTRES</span>
    <strong>Modalidad</strong><span>PRESENCIAL</span>
  </div>`;

export const UAUTONOMA_LISTING = `
  <a href="https://admision.uautonoma.cl/carreras/derecho/">Derecho</a>
  <a href="/carreras/derecho-vespertino/">Vespertino</a>
  <a href="/carreras/online/">Online</a>`;

export const UAUTONOMA_PAGE = `
  <h1>Carrera de Derecho</h1>
  <button class="nav-link" data-bs-target="#temuco">Temuco</button>
  <div id="temuco"><ul>
    <li><strong>Primer seleccionado:</strong> 850,2</li>
    <li><strong>Último seleccionado:</strong> 510,4</li>
  </ul></div>
  <h4 class="title">Título profesional</h4><div class="text"><p>Abogado</p></div>
  <h4 class="title">Grado académico</h4><div class="text"><p>Licenciado en Ciencias Jurídicas</p></div>
  <h4 class="title">Duración</h4><div class="text"><p>10 Semestres</p></div>
  <span>Modalidad Diurna</span>
  <h2>¿Qué es Derecho?</h2>
  <p>Corto.</p>
  <p>La carrera forma abogados capaces de interpretar y aplicar el ordenamiento jurídico chileno con ética y compromiso social.</p>
  <a href="/docs/malla-derecho.pdf">Descargar</a>`;

export const UMAYOR_LISTING = `
  <a href="https://www.umayor.cl/um/carreras/odontologia-temuco">Odontología</a>
  <a href="https://www.umayor.cl/um/carreras/odontologia-santiago">Santiago</a>`;

export const UMAYOR_PAGE = `
  <h1>Odontología</h1>
  <div class="box-resumen"><h4>Título profesional</h4><p>Cirujano Dentista</p></div>
  <div class="box-resumen"><h4>Grado académico</h4><p>Licenciado en Odontología</p></div>
  <div class="box-resumen"><h4>Duración</h4><p>12 Semestres</p></div>
  <div class="box-resumen"><h4>Régimen</h4><p>Diurno</p></div>
  <div class="txt-descripcion"><p> </p><p>Odontología con práctica temprana.</p></div>
  <a href="/um/mallas/odontologia.pdf">Malla</a>`;

export const UST_PAGE = `
  <a class="sede-link" title="Ver sede Temuco">Temuco</a>
  <h2 class="carrera__info__title">Título</h2><p class="carrera__info__text">Kinesiólogo<small>nota</small></p>
  <h2 class="carrera__info__title">Grado académico</h2><p class="carrera__info__text">Licenciado en Kinesiología</p>
  <h2 class="carrera__info__title">Duración</h2><p class="carrera__info__text">10 Semestres</p>
  <h2 class="carrera__info__title">Jornada</h2><p class="carrera__info__text">Diurna</p>
  <div class="carrera__descripcion__body"><p>Kinesiología orientada a la rehabilitación.</p></div>
  <a href="/mallas/kine.pdf">Malla curricular</a>`;

/** Respuesta por URL de las fichas, tal como la entregaría fetchHtml (null = HTTP 404). */
export const PAGES: Record<string, string> = {
  'https://admision.ufro.cl/carreras-temuco/': UFRO_LISTING,
  'https://admision.ufro.cl/medicina/': UFRO_PAGE,
  'https://admision.uct.cl/carreras/': UCT_LISTING,
  'https://admision.uct.cl/enfermeria/': UCT_PAGE,
  'https://admision.uautonoma.cl/carreras/': UAUTONOMA_LISTING,
  'https://admision.uautonoma.cl/carreras/derecho/': UAUTONOMA_PAGE,
  'https://www.admisionmayor.cl/admision-temuco/carreras': UMAYOR_LISTING,
  'https://www.umayor.cl/um/carreras/odontologia-temuco': UMAYOR_PAGE,
  'https://www.ust.cl/carreras/kinesiologia/': UST_PAGE,
};
