import { execSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

const profile = process.argv[2] ?? 'load';
if (!['smoke', 'load', 'stress'].includes(profile)) throw new Error(`Perfil desconocido: ${profile}`);

const API = 'http://localhost:3000';
const psql = 'docker compose exec -T postgres';
const env = {
  ...process.env,
  DATABASE_URL: 'postgresql://vocapath:vocapath@localhost:5432/vocapath_load',
  JWT_SECRET: randomBytes(32).toString('hex'),
  JWT_ACCESS_EXPIRES_IN: '1h',
  AUTH_RATE_LIMIT: '1000000',
  PORT: '3000',
};
const run = (command, options = {}) => execSync(command, { stdio: 'inherit', env, ...options });
const healthy = () => fetch(`${API}/health`).then((r) => r.ok, () => false);

// Si ya hay una API arriba, la prueba escribiría en su base y no en la de carga.
if (await healthy()) throw new Error('Ya hay una API en el puerto 3000: detenla antes de ejecutar la prueba');

run('docker compose up -d --wait postgres');
run('docker compose -f load/docker-compose.yml up -d prometheus grafana');
run(`${psql} dropdb -U vocapath --if-exists --force vocapath_load`);
run(`${psql} createdb -U vocapath vocapath_load`);
run('pnpm run db:migrate');
run('pnpm run db:seed');
run(`${psql} psql -q -v ON_ERROR_STOP=1 -U vocapath -d vocapath_load`, {
  input: readFileSync('load/seed.sql'),
  stdio: ['pipe', 'inherit', 'inherit'],
});
run('pnpm run build');

const api = spawn(process.execPath, ['-r', './load/metrics.cjs', 'dist/main.js'], {
  env,
  stdio: ['ignore', 'ignore', 'inherit'],
});
try {
  for (let i = 0; !(await healthy()); i++) {
    if (i > 60 || api.exitCode !== null) throw new Error('La API no arrancó');
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  run(
    `docker compose -f load/docker-compose.yml run --rm k6 run --no-usage-report -o experimental-prometheus-rw -e PROFILE=${profile} /scripts/api.js`,
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = error.status ?? 1;
} finally {
  api.kill();
  console.log('Grafana: http://localhost:3001/d/vocapath-load');
}
