# Pruebas de carga y estrés (Foro 10, ICC735)

Herramientas: Grafana k6, Python 3 (`pandas`, `matplotlib`, `psutil`), Docker.

## Preparación (PowerShell, desde la raíz del backend)

Base de datos desechable en el puerto 5433 (el seed **borra** sus tablas):

```powershell
docker run -d --name vocapath-perf-db -e POSTGRES_USER=vocapath -e POSTGRES_PASSWORD=vocapath -e POSTGRES_DB=vocapath -p 127.0.0.1:5433:5432 postgres:17-alpine
```

```powershell
$env:DATABASE_URL = "postgresql://vocapath:vocapath@127.0.0.1:5433/vocapath"; corepack pnpm install --frozen-lockfile; corepack pnpm run build; corepack pnpm run db:migrate; corepack pnpm run db:seed; node perf-tests/seed-perf.mjs
```

## Ejecución

`run.py` levanta la API compilada (`NODE_ENV=production`, `JWT_SECRET` aleatorio) en el puerto 3000, ejecuta k6 y
registra CPU, memoria, event loop y conexiones. El puerto 3000 debe estar libre.

```powershell
python perf-tests/run.py capacity
```

```powershell
python perf-tests/run.py load
```

```powershell
python perf-tests/run.py stress
```

```powershell
python perf-tests/run.py resilience
```

```powershell
python perf-tests/run.py concurrency
```

```powershell
python perf-tests/run.py ab
```

```powershell
python perf-tests/analyze.py
```

```powershell
python perf-tests/build_report.py
```

## Archivos

| Archivo | Contenido |
|---|---|
| `load-test.js` | Carga: 200 VUs (normal) y 500 VUs (pico), 9 min |
| `stress-test.js` | Estrés: escalones de 500 a 3000 VUs y recuperación, 11 min 20 s |
| `capacity-test.js` | Un endpoint aislado con 50 VUs sin pausas |
| `ab-test.js` | Compara variantes del servidor a 2000 VUs |
| `resilience-test.js` | 30 VUs mientras PostgreSQL se detiene 20 s |
| `concurrency-test.js` | Envíos simultáneos del mismo ensayo PAES |
| `lib/common.js` | Recorrido del estudiante, etiquetas y umbrales |
| `lib/eventloop-probe.mjs` | Utilización y retraso del event loop |
| `seed-perf.mjs`, `test-data.json` | Datos sintéticos: 5 universidades, 200 carreras, 3000 cuentas |
| `results/` | Resúmenes, series, gráficos (`charts/`) y `metrics.json` |

Los CSV crudos de k6 (`results/**/raw.csv.gz`) no se versionan por su tamaño; se regeneran con `run.py`.

Para borrar la base de pruebas al terminar: `docker rm -f vocapath-perf-db`.
