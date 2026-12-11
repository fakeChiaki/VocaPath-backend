// Datos SINTÉTICOS y deterministas para las pruebas de rendimiento.
// Ejecutar después de `db:migrate` y `db:seed`, solo contra la base desechable (puerto 5433).
import { readFileSync } from 'node:fs';
import bcrypt from 'bcrypt';
import postgres from 'postgres';

const url = process.env.DATABASE_URL ?? '';
if (!/@(localhost|127\.0\.0\.1):5433\//.test(url)) {
  throw new Error('Este seed borra datos: DATABASE_URL debe apuntar a la base de pruebas en localhost:5433');
}

const data = JSON.parse(readFileSync(new URL('./test-data.json', import.meta.url), 'utf8'));
const sql = postgres(url, { onnotice: () => {} });

// Generador pseudoaleatorio con semilla fija (mulberry32) para que cada corrida use los mismos datos.
let seed = 735;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (min, max) => Math.floor(random() * (max - min + 1)) + min;
const pick = (list) => list[int(0, list.length - 1)];

const universities = [
  ['UFRO', 'Universidad de La Frontera', '#2563eb'],
  ['UCT', 'Universidad Católica de Temuco', '#dc2626'],
  ['UAutónoma', 'Universidad Autónoma de Chile', '#16a34a'],
  ['UMayor', 'Universidad Mayor', '#ea580c'],
  ['UST', 'Universidad Santo Tomás', '#0d9488'],
].map(([name, fullName, color]) => ({
  name,
  full_name: fullName,
  city: 'Temuco',
  color,
  website_url: 'https://example.test',
}));

const bases = ['Ingeniería Civil', 'Ingeniería en', 'Pedagogía en', 'Licenciatura en', 'Técnico en', 'Administración de'];
const fields = ['Informática', 'Industrial', 'Matemática', 'Enfermería', 'Kinesiología', 'Derecho', 'Agronomía', 'Diseño'];
const areaCodes = ['salud', 'ingenieria', 'social', 'derecho', 'educacion', 'negocios', 'arte'];
const profile =
  'Dato sintético para pruebas de rendimiento. La persona titulada de este programa integra conocimientos ' +
  'disciplinares y habilidades transversales para diagnosticar problemas, diseñar soluciones y liderar equipos ' +
  'de trabajo en organizaciones públicas y privadas, con compromiso ético, enfoque territorial, ' +
  'responsabilidad social y capacidad de aprendizaje autónomo a lo largo de su trayectoria profesional.';

const weightSets = [
  { nem: 10, ranking: 30, lectora: 15, matematica: 25, matematica2: 0, historia: 0, ciencias: 20 },
  { nem: 20, ranking: 20, lectora: 25, matematica: 35, matematica2: 0, historia: 0, ciencias: 0 },
  { nem: 20, ranking: 40, lectora: 10, matematica: 20, matematica2: 0, historia: 10, ciencias: 10, historiaOCiencias: true },
];

await sql`TRUNCATE users, careers, universities, paes_dates CASCADE`;

const insertedUniversities = await sql`INSERT INTO universities ${sql(universities)} RETURNING id`;

const careers = Array.from({ length: data.careers }, (_, i) => ({
  university_id: insertedUniversities[i % insertedUniversities.length].id,
  area_code: pick(areaCodes),
  external_code: String(20000 + i),
  name: `${pick(bases)} ${pick(fields)} (sintética ${i + 1})`,
  title: `Título profesional sintético ${i + 1}`,
  degree: 'Licenciatura',
  duration: `${int(8, 12)} semestres`,
  regimen: 'Diurno',
  vacantes: int(20, 120),
  first_selected_score: int(750, 950),
  cutoff_score: int(480, 850),
  profile,
  curriculum_url: `https://example.test/malla/${i + 1}`,
  weights: sql.json(pick(weightSets)),
  source_url: 'https://example.test/fuente',
}));
await sql`INSERT INTO careers ${sql(careers)}`;

const phases = ['Inscripción', 'Rendición', 'Resultados', 'Postulación', 'Matrícula'];
const dates = Array.from({ length: 10 }, (_, i) => ({
  phase: phases[i % phases.length],
  title: `Hito sintético ${i + 1}`,
  date_start: `2027-${String((i % 12) + 1).padStart(2, '0')}-10`,
  date_label: `Hito ${i + 1} (sintético)`,
  status: 'Programado',
  icon: 'calendar',
  source_url: 'https://example.test/fechas',
}));
await sql`INSERT INTO paes_dates ${sql(dates)}`;

// Un solo hash (mismo costo bcrypt = 10 que usa AuthService) reutilizado en todas las cuentas de prueba.
const passwordHash = await bcrypt.hash(data.password, 10);
const users = Array.from({ length: data.users }, (_, i) => ({
  name: `Estudiante de prueba ${i + 1}`,
  email: `perf${String(i + 1).padStart(4, '0')}@${data.emailDomain}`,
  password_hash: passwordHash,
}));
for (let i = 0; i < users.length; i += 500) {
  await sql`INSERT INTO users ${sql(users.slice(i, i + 500))}`;
}

// Cada cuenta queda con todos los puntajes, para que el simulador recorra su ruta completa.
await sql`
  INSERT INTO user_scores (user_id, factor, value, source)
  SELECT u.id, f.factor, 550 + (abs(hashtext(u.email || f.factor::text)) % 351), 'manual'
  FROM users u CROSS JOIN unnest(enum_range(NULL::score_factor)) AS f(factor)`;
await sql`ANALYZE`;

const [counts] = await sql`
  SELECT (SELECT count(*) FROM universities) AS universidades, (SELECT count(*) FROM careers) AS carreras,
         (SELECT count(*) FROM users) AS usuarios, (SELECT count(*) FROM user_scores) AS puntajes,
         (SELECT count(*) FROM paes_questions) AS preguntas`;
console.log(counts);
await sql.end();
