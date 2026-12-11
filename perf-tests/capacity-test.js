// CAPACIDAD POR ENDPOINT: un solo endpoint, 50 VUs sin tiempo de espera.
// Sirve para aislar el cuello de botella de cada ruta.
import http from 'k6/http';
import { check } from 'k6';
import {
  BASE_URL,
  TREND_STATS,
  SYSTEM_TAGS,
  params,
  login,
  setupSessions,
  vuToken,
  summaryFile,
} from './lib/common.js';

const ENDPOINT = __ENV.ENDPOINT || 'careers';
const VUS = Number(__ENV.VUS || 50);

export const options = {
  vus: VUS,
  duration: __ENV.DURATION || '20s',
  thresholds: {
    'http_req_duration{type:cap}': ['p(90)>=0'],
    'http_req_failed{type:cap}': ['rate>=0'],
    'http_reqs{type:cap}': ['count>=0'],
  },
  systemTags: SYSTEM_TAGS,
  summaryTrendStats: TREND_STATS,
};

export const setup = () => setupSessions();

export default function (session) {
  const index = __VU - 1;
  const token = vuToken();
  const careers = session.careers;
  const id = () => careers[Math.floor(Math.random() * careers.length)].id;
  const get = (path) =>
    http.get(`${BASE_URL}${path}`, params(ENDPOINT, 'cap', token));
  let res;

  if (ENDPOINT === 'careers') res = get('/careers');
  else if (ENDPOINT === 'search') res = get('/careers?search=Derecho');
  else if (ENDPOINT === 'detail') res = get(`/careers/${id()}`);
  else if (ENDPOINT === 'compare')
    res = get(`/careers/compare?ids=${careers[0].id},${careers[1].id}`);
  else if (ENDPOINT === 'simulator') res = get(`/simulator/${id()}`);
  else if (ENDPOINT === 'dates') res = get('/paes-dates');
  else res = login(index, ENDPOINT, 'cap');

  check(res, { 'código HTTP esperado': (r) => r.status === 200 });
}

export const handleSummary = summaryFile;
