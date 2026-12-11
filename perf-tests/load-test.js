// PRUEBA DE CARGA: tráfico normal y pico esperado (ramp-up, meseta, ramp-down).
// Verifica RNF01 (p90 <= 300 ms en lecturas) y tasa de errores < 1 %.
import {
  SYSTEM_TAGS,
  TREND_STATS,
  thresholds,
  setupSessions,
  studentAction,
  summaryFile,
} from './lib/common.js';

const NORMAL = Number(__ENV.NORMAL_VUS || 200);
const PEAK = Number(__ENV.PEAK_VUS || 500);

export const options = {
  scenarios: {
    carga: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: NORMAL }, // ramp-up
        { duration: '3m', target: NORMAL }, // meseta normal
        { duration: '1m', target: PEAK }, // subida al pico
        { duration: '3m', target: PEAK }, // meseta pico
        { duration: '1m', target: 0 }, // ramp-down
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: thresholds(),
  systemTags: SYSTEM_TAGS,
  summaryTrendStats: TREND_STATS,
  setupTimeout: '3m',
};

export const setup = () => setupSessions();
export default (session) => studentAction(session);
export const handleSummary = summaryFile;
