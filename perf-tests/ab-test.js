// COMPARACIÓN A/B: el mismo recorrido a 2000 VUs (sobre el punto de saturación) contra variantes del servidor.
import { SYSTEM_TAGS, TREND_STATS, setupSessions, studentAction, summaryFile } from './lib/common.js';

export const options = {
  scenarios: {
    ab: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 2000 },
        { duration: '60s', target: 2000 },
      ],
      gracefulStop: '5s',
    },
  },
  systemTags: SYSTEM_TAGS,
  summaryTrendStats: TREND_STATS,
};

export const setup = () => setupSessions();
export default (session) => studentAction(session);
export const handleSummary = summaryFile;
