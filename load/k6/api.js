import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://host.docker.internal:3000';
const PROFILE = __ENV.PROFILE || 'load';
const PASSWORD = 'Carga1234';

const hold = (target, duration) => [
  { duration: '30s', target },
  { duration, target },
];

const PROFILES = {
  smoke: { users: 1, scenario: { executor: 'shared-iterations', vus: 1, iterations: 1 } },
  load: {
    users: 50,
    scenario: {
      executor: 'ramping-vus',
      stages: [
        { duration: '1m', target: 50 },
        { duration: '5m', target: 50 },
        { duration: '1m', target: 0 },
      ],
    },
  },
  stress: {
    users: 400,
    scenario: {
      executor: 'ramping-vus',
      stages: [...hold(50, '90s'), ...hold(100, '90s'), ...hold(200, '90s'), ...hold(400, '90s'), { duration: '1m', target: 0 }],
    },
  },
};

const ENDPOINTS = [
  'GET /health',
  'POST /auth/register',
  'POST /auth/login',
  'GET /auth/me',
  'POST /auth/refresh',
  'POST /auth/logout',
  'GET /careers',
  'GET /careers/compare',
  'GET /careers/:id',
  'GET /universities',
  'GET /universities/:id',
  'GET /paes-dates',
  'GET /favorites',
  'POST /favorites/:careerId',
  'DELETE /favorites/:careerId',
  'GET /scores',
  'PUT /scores/:factor',
  'DELETE /scores/:factor',
  'GET /simulator/:careerId',
  'GET /vocational-tests/questions',
  'POST /vocational-tests/attempts',
  'GET /vocational-tests/attempts',
  'GET /paes-tests/questions',
  'POST /paes-tests/attempts',
  'GET /paes-tests/attempts/:subject',
];

export const options = {
  scenarios: { [PROFILE]: PROFILES[PROFILE].scenario },
  setupTimeout: '3m',
  summaryTrendStats: ['avg', 'p(90)', 'p(95)', 'p(99)', 'max'],
  thresholds: {
    // RNF01: las lecturas responden en 300 ms o menos en el percentil 90.
    'http_req_duration{type:read}': ['p(90)<=300'],
    http_req_failed: ['rate<0.01'],
    // Estos umbrales siempre pasan: solo hacen que k6 reporte cada endpoint por separado.
    ...Object.fromEntries(
      ENDPOINTS.flatMap((name) => [
        [`http_req_duration{name:${name}}`, ['max>=0']],
        [`http_reqs{name:${name}}`, ['count>=0']],
        [`http_req_failed{name:${name}}`, ['rate>=0']],
      ]),
    ),
  },
};

function params(name, type, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return { headers, tags: { name, type } };
}

function call(method, path, name, token, body) {
  const type = method === 'GET' ? 'read' : 'write';
  const response = http.request(method, `${BASE_URL}${path}`, body ? JSON.stringify(body) : null, params(name, type, token));
  check(response, { 'respuesta 2xx': (r) => r.status >= 200 && r.status < 300 });
  return response;
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const score = () => 500 + Math.floor(Math.random() * 400);
const account = (email) => ({ name: 'Usuario de carga', email, password: PASSWORD, confirmPassword: PASSWORD });

function setupRequest(method, path, token, body) {
  const response = http.request(method, `${BASE_URL}${path}`, body ? JSON.stringify(body) : null, params('setup', 'setup', token));
  if (response.status >= 300) exec.test.abort(`setup: ${method} ${path} respondió ${response.status}`);
  return response;
}

export function setup() {
  const runId = Date.now();
  const tokens = [];
  for (let i = 0; i < PROFILES[PROFILE].users; i++) {
    const email = `vu${i}-${runId}@load.test`;
    setupRequest('POST', '/auth/register', null, account(email));
    const token = setupRequest('POST', '/auth/login', null, { email, password: PASSWORD }).json('accessToken');
    for (const factor of ['nem', 'ranking', 'lectora', 'matematica']) {
      setupRequest('PUT', `/scores/${factor}`, token, { value: score() });
    }
    tokens.push(token);
  }
  return {
    runId,
    tokens,
    careers: setupRequest('GET', '/careers', tokens[0]).json().map((c) => c.id),
    universities: setupRequest('GET', '/universities', tokens[0]).json().map((u) => u.id),
    vocational: setupRequest('GET', '/vocational-tests/questions', tokens[0]).json(),
    paes: setupRequest('GET', '/paes-tests/questions?subject=lectora', tokens[0]).json(),
  };
}

function think() {
  if (PROFILE !== 'smoke') sleep(1);
}

const sometimes = () => PROFILE === 'smoke' || Math.random() < 0.1;

export default function (data) {
  const token = data.tokens[(exec.vu.idInTest - 1) % data.tokens.length];
  const index = Math.floor(Math.random() * data.careers.length);
  const career = data.careers[index];
  const other = data.careers[(index + 1) % data.careers.length];
  const university = pick(data.universities);

  call('GET', '/careers', 'GET /careers', token);
  call('GET', '/careers?search=Carrera%201', 'GET /careers', token);
  call('GET', `/careers?universityId=${university}`, 'GET /careers', token);
  call('GET', `/careers/${career}`, 'GET /careers/:id', token);
  call('GET', `/careers/compare?ids=${career},${other}`, 'GET /careers/compare', token);
  call('GET', '/universities', 'GET /universities', token);
  call('GET', `/universities/${university}`, 'GET /universities/:id', token);
  call('GET', '/paes-dates', 'GET /paes-dates', token);
  think();

  call('GET', '/auth/me', 'GET /auth/me', token);
  call('POST', `/favorites/${career}`, 'POST /favorites/:careerId', token);
  call('GET', '/favorites', 'GET /favorites', token);
  call('DELETE', `/favorites/${career}`, 'DELETE /favorites/:careerId', token);
  think();

  call('PUT', '/scores/nem', 'PUT /scores/:factor', token, { value: score() });
  call('PUT', '/scores/historia', 'PUT /scores/:factor', token, { value: score() });
  call('DELETE', '/scores/historia', 'DELETE /scores/:factor', token);
  call('GET', '/scores', 'GET /scores', token);
  call('GET', `/simulator/${career}`, 'GET /simulator/:careerId', token);
  think();

  call('GET', '/vocational-tests/questions', 'GET /vocational-tests/questions', token);
  if (sometimes()) {
    call('POST', '/vocational-tests/attempts', 'POST /vocational-tests/attempts', token, {
      answers: data.vocational.map((q) => ({ questionId: q.id, optionId: pick(q.options).id })),
    });
  }
  call('GET', '/vocational-tests/attempts', 'GET /vocational-tests/attempts', token);
  think();

  call('GET', '/paes-tests/questions?subject=lectora', 'GET /paes-tests/questions', token);
  call('POST', '/paes-tests/attempts', 'POST /paes-tests/attempts', token, {
    subject: 'lectora',
    answers: data.paes.map((q) => ({ questionId: q.id, selectedIndex: Math.floor(Math.random() * q.options.length) })),
  });
  call('GET', '/paes-tests/attempts/lectora', 'GET /paes-tests/attempts/:subject', token);
  think();

  if (sometimes()) {
    const email = `s${exec.vu.idInTest}-${exec.vu.iterationInScenario}-${data.runId}@load.test`;
    call('GET', '/health', 'GET /health');
    call('POST', '/auth/register', 'POST /auth/register', null, account(email));
    call('POST', '/auth/login', 'POST /auth/login', null, { email, password: PASSWORD });
    call('POST', '/auth/refresh', 'POST /auth/refresh');
    call('POST', '/auth/logout', 'POST /auth/logout');
  }
}

function table(data) {
  const ms = (value) => value.toFixed(1);
  const value = (metric) => data.metrics[metric].values;
  const row = (label, suffix) => {
    const duration = value(`http_req_duration${suffix}`);
    const requests = value(`http_reqs${suffix}`);
    const errors = value(`http_req_failed${suffix}`).rate * 100;
    return `| ${label} | ${requests.count} | ${requests.rate.toFixed(1)} | ${ms(duration.avg)} | ${ms(duration['p(90)'])} | ${ms(duration['p(95)'])} | ${ms(duration['p(99)'])} | ${ms(duration.max)} | ${errors.toFixed(2)}% |`;
  };
  return [
    `# Resultados: ${PROFILE}`,
    '',
    `Lecturas, p90: ${ms(value('http_req_duration{type:read}')['p(90)'])} ms (umbral 300 ms)`,
    '',
    '| Endpoint | Peticiones | por segundo | media ms | p90 ms | p95 ms | p99 ms | máx ms | errores |',
    '|---|---|---|---|---|---|---|---|---|',
    row('**Total**', ''),
    ...ENDPOINTS.map((name) => row(name, `{name:${name}}`)),
    '',
  ].join('\n');
}

export function handleSummary(data) {
  delete data.setup_data;
  const markdown = table(data);
  return {
    stdout: markdown,
    [`/results/${PROFILE}.md`]: markdown,
    [`/results/${PROFILE}.json`]: JSON.stringify(data, null, 2),
  };
}
