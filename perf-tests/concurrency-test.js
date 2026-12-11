// CONCURRENCIA TRANSACCIONAL: la MISMA cuenta envía el mismo ensayo PAES en paralelo
// (doble clic, reintentos de red o dos pestañas). Cuenta cuántas peticiones fallan.
import { Counter } from 'k6/metrics';
import {
  TREND_STATS,
  SYSTEM_TAGS,
  setupSessions,
  vuToken,
  paesTest,
  summaryFile,
} from './lib/common.js';

const created = new Counter('intentos_creados');
const rejected = new Counter('intentos_rechazados');
const errors = new Counter('intentos_error_500');

export const options = {
  scenarios: {
    carrera: { executor: 'per-vu-iterations', vus: 10, iterations: 30 },
  },
  thresholds: {
    intentos_creados: ['count>=0'],
    intentos_rechazados: ['count>=0'],
    intentos_error_500: ['count>=0'],
  },
  systemTags: SYSTEM_TAGS,
  summaryTrendStats: TREND_STATS,
};

export const setup = () => setupSessions();

export default function () {
  const res = paesTest(vuToken(0), 0, 'lectora'); // todos los VUs usan la cuenta 1
  if (!res) return;
  if (res.status === 201) created.add(1);
  else if (res.status >= 500) errors.add(1);
  else rejected.add(1);
}

export const handleSummary = summaryFile;
