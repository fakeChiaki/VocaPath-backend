// RESILIENCIA (RNF04): carga baja constante mientras run.py detiene PostgreSQL 20 s y lo vuelve a levantar.
import {
  TREND_STATS,
  SYSTEM_TAGS,
  setupSessions,
  studentAction,
  summaryFile,
} from './lib/common.js';

export const options = {
  scenarios: {
    resiliencia: { executor: 'constant-vus', vus: 30, duration: '110s' },
  },
  systemTags: SYSTEM_TAGS,
  summaryTrendStats: TREND_STATS,
};

export const setup = () => setupSessions();
export default (session) => studentAction(session, 0.5);
export const handleSummary = summaryFile;
