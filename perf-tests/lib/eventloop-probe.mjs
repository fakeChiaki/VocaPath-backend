// Se precarga con `node --import` (no modifica la aplicación): registra cada segundo
// la utilización y el retraso del event loop del proceso de la API.
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { appendFileSync, writeFileSync } from 'node:fs';

const file = process.env.PERF_PROBE_FILE;
if (file) {
  const delay = monitorEventLoopDelay({ resolution: 10 });
  delay.enable();
  let last = performance.eventLoopUtilization();
  writeFileSync(file, 'ts,elu,eld_p50_ms,eld_p99_ms\n');
  setInterval(() => {
    const now = performance.eventLoopUtilization();
    const { utilization } = performance.eventLoopUtilization(now, last);
    last = now;
    appendFileSync(
      file,
      `${(Date.now() / 1000).toFixed(1)},${utilization.toFixed(4)},` +
        `${(delay.percentile(50) / 1e6).toFixed(2)},${(delay.percentile(99) / 1e6).toFixed(2)}\n`,
    );
    delay.reset();
  }, 1000).unref();
}
