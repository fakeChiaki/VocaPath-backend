// PRUEBA DE ESTRÉS: escalones crecientes hasta superar la capacidad, y luego recuperación.
// Mismo recorrido de usuario que la prueba de carga; solo cambia la cantidad de VUs.
import {
  SYSTEM_TAGS,
  TREND_STATS,
  thresholds,
  setupSessions,
  studentAction,
  summaryFile,
} from './lib/common.js';

export const STEPS = (__ENV.STEPS || '500,1000,1500,2000,2500,3000')
  .split(',')
  .map(Number);
const RECOVERY_VUS = Number(__ENV.RECOVERY_VUS || 200);

const stages = [];
for (const target of STEPS) {
  stages.push({ duration: '20s', target }); // subida al escalón
  stages.push({ duration: '70s', target }); // meseta del escalón
}
stages.push({ duration: '20s', target: RECOVERY_VUS }); // caída brusca de la carga
stages.push({ duration: '2m', target: RECOVERY_VUS }); // observación de la recuperación

export const options = {
  scenarios: {
    estres: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages,
      gracefulRampDown: '5s',
    },
  },
  thresholds: thresholds(), // aquí se espera que fallen: marcan el punto de ruptura
  systemTags: SYSTEM_TAGS,
  summaryTrendStats: TREND_STATS,
  setupTimeout: '3m',
};

export const setup = () => setupSessions();
export default (session) => studentAction(session);
export const handleSummary = summaryFile;
