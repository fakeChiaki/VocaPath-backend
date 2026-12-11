// Código compartido por los escenarios k6: autenticación, peticiones etiquetadas y recorrido del estudiante.
import http from 'k6/http';
import { check, sleep, fail } from 'k6';

export const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3000';
const data = JSON.parse(open('../test-data.json'));

// Etiquetas mínimas: mantienen liviano el CSV crudo y permiten agrupar por endpoint.
export const SYSTEM_TAGS = [
  'status',
  'method',
  'name',
  'group',
  'scenario',
  'expected_response',
];
export const TREND_STATS = [
  'min',
  'avg',
  'med',
  'p(90)',
  'p(95)',
  'p(99)',
  'max',
  'count',
];

export const READ_ENDPOINTS = [
  'GET /careers',
  'GET /careers/:id',
  'GET /careers/compare',
  'GET /simulator/:careerId',
  'GET /scores',
  'GET /universities',
  'GET /paes-dates',
  'GET /paes-tests/questions',
];
export const WRITE_ENDPOINTS = [
  'POST /auth/login',
  'POST /paes-tests/attempts',
];

// RNF01: p90 <= 300 ms en lecturas. Objetivo del equipo para errores: < 1 %.
export function thresholds() {
  const result = {
    'http_req_duration{type:read}': ['p(90)<=300'],
    'http_req_duration{type:write}': ['p(90)>=0'],
    'http_req_duration{type:login}': ['p(90)>=0'],
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
  };
  // k6 solo reporta submétricas que tengan un umbral declarado.
  for (const name of READ_ENDPOINTS)
    result[`http_req_duration{endpoint:${name}}`] = ['p(90)<=300'];
  for (const name of WRITE_ENDPOINTS)
    result[`http_req_duration{endpoint:${name}}`] = ['p(90)>=0'];
  return result;
}

export function params(endpoint, type, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return { headers, tags: { name: endpoint, endpoint, type } };
}

export const email = (index) =>
  `perf${String(index + 1).padStart(4, '0')}@${data.emailDomain}`;

export function login(index, endpoint = 'POST /auth/login', type = 'login') {
  const body = JSON.stringify({ email: email(index), password: data.password });
  return http.post(`${BASE_URL}/auth/login`, body, params(endpoint, type));
}

// setup(): solo obtiene los ids de carreras. Cada VU inicia su propia sesión al empezar,
// igual que un estudiante que llega al sitio (UC02).
export function setupSessions() {
  const auth = login(0, 'setup', 'setup');
  if (auth.status !== 200) fail(`setup: login respondió ${auth.status}`);
  const res = http.get(
    `${BASE_URL}/careers`,
    params('setup', 'setup', auth.json('accessToken')),
  );
  if (res.status !== 200) fail(`setup: /careers respondió ${res.status}`);
  return {
    careers: res
      .json()
      .map((c) => ({ id: c.id, universityId: c.universityId })),
  };
}

// Token de la sesión de este VU (cada VU tiene su propia copia de esta variable).
let sessionToken;
export function vuToken(index = __VU - 1) {
  if (!sessionToken) {
    const res = login(index % data.users);
    if (ok(res)) sessionToken = res.json('accessToken');
  }
  return sessionToken;
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const ok = (res, status = 200) =>
  check(res, { 'código HTTP esperado': (r) => r.status === status });
const get = (path, endpoint, token) =>
  ok(http.get(`${BASE_URL}${path}`, params(endpoint, 'read', token)));
const think = (scale) => sleep((0.5 + Math.random()) * scale);

function explore(session, token, pause) {
  const roll = Math.random();
  let query = '';
  if (roll > 0.5 && roll <= 0.8)
    query = `?search=${pick(['Ingenier', 'Pedagog', 'Enfermer', 'Derecho'])}`;
  else if (roll > 0.8)
    query = `?universityId=${pick(session.careers).universityId}`;
  get(`/careers${query}`, 'GET /careers', token); // UC08
  think(pause);
  get(`/careers/${pick(session.careers).id}`, 'GET /careers/:id', token);
}

function compare(session, token) {
  const first = pick(session.careers).id;
  let second = pick(session.careers).id;
  while (second === first) second = pick(session.careers).id;
  get(`/careers/compare?ids=${first},${second}`, 'GET /careers/compare', token); // UC10
}

function simulate(session, token, pause) {
  get('/scores', 'GET /scores', token); // UC06
  think(pause);
  get(
    `/simulator/${pick(session.careers).id}`,
    'GET /simulator/:careerId',
    token,
  ); // UC12
}

function information(token) {
  get('/paes-dates', 'GET /paes-dates', token); // UC07
  get('/universities', 'GET /universities', token); // UC09
}

export function paesTest(
  token,
  pause,
  subject = pick(['lectora', 'matematica', 'historia', 'ciencias']),
) {
  const mencion =
    subject === 'ciencias'
      ? pick(['biologia', 'fisica', 'quimica'])
      : 'ninguna';
  const res = http.get(
    `${BASE_URL}/paes-tests/questions?subject=${subject}&mencion=${mencion}`,
    params('GET /paes-tests/questions', 'read', token),
  );
  if (!ok(res)) return null;
  const answers = res
    .json()
    .map((q) => ({
      questionId: q.id,
      selectedIndex: Math.floor(Math.random() * 4),
    }));
  think(pause);
  const post = http.post(
    `${BASE_URL}/paes-tests/attempts`, // UC05
    JSON.stringify({ subject, mencion, answers }),
    params('POST /paes-tests/attempts', 'write', token),
  );
  ok(post, 201);
  return post;
}

// Una "acción" de un estudiante. Mezcla: 40 % explorar, 15 % comparar, 15 % simular,
// 10 % información, 10 % rendir prueba y 10 % iniciar sesión.
export function studentAction(session, pause = 2) {
  const token = vuToken();
  if (!token) return think(pause);
  const roll = Math.random();

  if (roll < 0.4) explore(session, token, pause);
  else if (roll < 0.55) compare(session, token);
  else if (roll < 0.7) simulate(session, token, pause);
  else if (roll < 0.8) information(token);
  else if (roll < 0.9) paesTest(token, pause);
  else ok(login((__VU - 1) % data.users));

  think(pause);
}

export function summaryFile(summary) {
  const out = __ENV.OUT_DIR || '.';
  return { [`${out}/summary.json`]: JSON.stringify(summary, null, 2) };
}
