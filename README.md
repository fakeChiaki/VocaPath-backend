# VocaPath-backend

API REST para VocaPath: registro/login de usuarios, catálogo de universidades y carreras, fechas del proceso PAES, prueba tipo PAES, test vocacional, puntajes, favoritas, comparador y simulador de postulación.

## Tecnologías

- **NestJS 12** (arquitectura de monolito modular, ESM)
- **TypeScript**
- **PostgreSQL** + **Drizzle ORM** (`drizzle-kit` para migraciones)
- **Passport** (`passport-local` para login, `passport-jwt` para rutas protegidas) + **bcrypt** para el hash de contraseñas
- **JWT**: access token de vida corta (Authorization header) + refresh token de vida larga (cookie httpOnly, con rotación y revocación en logout)
- **class-validator** / **class-transformer** para validar los DTOs de entrada
- **Docker Compose** para levantar Postgres en desarrollo
- **Vitest** (pruebas unitarias y de integración, con cobertura V8) + **Cucumber.js** (BDD con escenarios Gherkin en español) + **supertest** y `@nestjs/testing`
- **SonarQube Cloud** para la calidad del código (opcionalmente, un servidor local en Docker)

## Requisitos

- [Node.js](https://nodejs.org/) 24 (la versión del CI; el mínimo es 22.13)
- [pnpm](https://pnpm.io/) como gestor de paquetes
- [Docker](https://www.docker.com/) (Docker Desktop en Windows/Mac) para levantar Postgres localmente

## Puesta en marcha

```bash
pnpm install                      # instalar dependencias
cp .env.example .env              # crear el archivo de entorno local
docker compose up -d              # levantar Postgres en localhost:5432
pnpm run db:migrate                # aplicar las migraciones
pnpm run db:seed                   # cargar áreas y bancos de preguntas (PAES y vocacional)
pnpm run scrape                    # scraping de universidades, carreras y fechas PAES (DEMRE + sitios de Temuco)
pnpm run start:dev                 # servidor de desarrollo con watch (http://localhost:3000)
```

Edita `.env` si necesitas cambiar algún valor (por ejemplo, generar un `JWT_SECRET` propio en vez del de ejemplo).

## Variables de entorno

| Variable | Descripción | Valor de ejemplo |
|---|---|---|
| `DATABASE_URL` | Cadena de conexión a Postgres | `postgresql://vocapath:vocapath@localhost:5432/vocapath` |
| `PORT` | Puerto donde escucha la API | `3000` |
| `FRONTEND_URL` | Origen permitido por CORS (con credenciales) | `http://localhost:5173` |
| `JWT_SECRET` | Secreto para firmar los access tokens | *(definir uno propio, no usar el de ejemplo)* |
| `JWT_ACCESS_EXPIRES_IN` | Duración del access token | `15m` |
| `REFRESH_TOKEN_EXPIRES_IN_DAYS` | Duración del refresh token, en días | `7` |
| `AUTH_RATE_LIMIT` | Intentos de registro e inicio de sesión por minuto y por IP | `10` |

Las credenciales de `docker-compose.yml` (usuario/clave/base `vocapath`) ya coinciden con el `DATABASE_URL` de `.env.example`.

`GET /health` (pública) responde `200` si la API y la base de datos contestan, y `503` si la base no está disponible.

## Scripts disponibles

```bash
pnpm run start          # levantar la app
pnpm run start:dev      # levantar la app con watch (recomendado en desarrollo)
pnpm run build          # compilar a dist/
pnpm run lint           # linter (oxlint)
pnpm run test              # tests unitarios (Vitest)
pnpm run test:integration  # tests de integración (requiere Postgres en Docker)
pnpm run test:bdd          # escenarios Gherkin (Cucumber; compila la app antes de correr)
pnpm run test:cov          # unitarias + integración con reporte de cobertura (coverage/)

pnpm run db:generate    # generar una migración a partir de cambios en src/database/schema
pnpm run db:migrate     # aplicar las migraciones pendientes contra DATABASE_URL
pnpm run db:seed        # cargar áreas y bancos de preguntas (idempotente, se puede correr varias veces)
pnpm run scrape         # compilar y ejecutar los scrapers de universidades, carreras y fechas PAES (idempotente)
pnpm run db:studio      # abrir Drizzle Studio para explorar la base de datos
```

## Estructura del proyecto

```
src/
├── auth/              # registro, login, refresh, logout, guards y estrategias de Passport
├── users/             # acceso a la tabla de usuarios
├── database/           # schema de Drizzle, migraciones y script de seed
├── universities/       # listado y detalle de universidades
├── careers/            # listado, búsqueda, detalle y comparador de carreras
├── favorites/          # carreras favoritas por usuario
├── paes-dates/         # fechas del proceso PAES
├── scraper/            # scrapers (oferta y calendario DEMRE, sitios de UFRO, UCT, U. Autónoma, U. Mayor y UST) y job semanal
├── paes-tests/         # banco de preguntas y rendición de la prueba tipo PAES
├── scores/             # "Mis Puntajes" (ingreso manual, eliminación)
├── vocational-tests/   # test vocacional y recomendación de carreras
└── simulator/           # simulador de postulación
```

## Base de datos

El modelo se define con Drizzle en `src/database/schema/` y las migraciones generadas viven en `src/database/migrations/`. Todas las tablas de contenido (universidades, carreras, fechas, banco de preguntas) tienen una restricción `unique`, así que tanto `pnpm run db:seed` como `pnpm run scrape` se pueden ejecutar varias veces sin duplicar datos.

El seed carga áreas y los bancos de preguntas. Universidades, carreras y fechas PAES no se siembran: las crea y actualiza `pnpm run scrape` a partir de la oferta del DEMRE y de los sitios de UFRO, UCT, U. Autónoma, U. Mayor y Santo Tomás (solo sedes de Temuco), y las fechas desde el calendario del DEMRE. Con el servidor levantado, los scrapers también corren solos cada lunes a las 03:00 (hora de Santiago); cada ejecución queda registrada en `scrape_runs`.

## Pruebas

Hay tres niveles de pruebas. Las de integración y las BDD usan una base **PostgreSQL real** llamada `vocapath_test`, distinta de la de desarrollo: se crea y migra sola la primera vez, así que solo hace falta tener Postgres arriba (`docker compose up -d`). No necesitan `.env`.

| Nivel | Comando | Qué prueba | Dónde está |
|---|---|---|---|
| Unitarias | `pnpm run test:unit` | Servicios, controladores, guard y estrategias de forma aislada (la base de datos se reemplaza por un doble: `test/support/fake-db.ts`) | `src/**/*.spec.ts` |
| Integración | `pnpm run test:integration` | La aplicación completa de Nest con supertest y Postgres real: autenticación y sesiones, puntajes, prueba PAES, simulador, favoritas, comparador, test vocacional, fechas PAES, carreras, universidades y scrapers (con las fuentes externas simuladas) | `test/integration/*.int-spec.ts` |
| BDD | `pnpm run test:bdd` | Escenarios Gherkin de los 12 casos de uso, con glue code que llama a la API real | `features/*.feature` y `features/step_definitions/` |

Cobertura: `pnpm run test:cov:unit` mide solo las unitarias y `pnpm run test:cov` suma unitarias e integración. Ambos generan `coverage/lcov.info` y un reporte HTML en `coverage/index.html`. El umbral es 70 % (líneas, ramas, funciones y sentencias) y la corrida falla si baja.

### Carga y estrés (k6 y Grafana)

Requiere Docker y el puerto 3000 libre. Cada corrida crea desde cero la base `vocapath_load`, compila la API, la levanta con el límite de autenticación elevado y ejecuta k6 contra los 25 endpoints.

| Comando | Perfil |
|---|---|
| `pnpm run test:load` | Sube a 50 usuarios virtuales en 1 minuto, los sostiene 5 y baja en 1 |
| `pnpm run test:stress` | Escalones de 50, 100, 200 y 400 usuarios virtuales |
| `node load/run.mjs smoke` | Una sola iteración, para comprobar que el script funciona |

El dashboard queda en <http://localhost:3001/d/vocapath-load> (p95/p99, peticiones por segundo, errores, CPU, memoria y event loop) y los resultados por endpoint en `load/results/`. El umbral es p90 ≤ 300 ms en las lecturas (RNF01) y menos de 1 % de errores; en estrés se espera superarlo. Para apagar el monitoreo: `docker compose -f load/docker-compose.yml down`.

El generador de carga y la API corren en el mismo equipo: las cifras sirven para comparar y encontrar cuellos de botella, no como capacidad de producción.

### Mutación (Stryker)

`pnpm run test:mutation` altera el código de los 12 casos de uso y comprueba que las pruebas unitarias detecten cada cambio. No necesita base de datos y tarda unos 15 minutos; el reporte queda en `reports/mutation/mutation.html`.

Última medición: 74,9 % (87,3 % sin los scrapers y 69,8 % en los scrapers). Se excluyen los mutantes estáticos, que concentraban el 62 % del tiempo. La corrida falla bajo 70 % y en GitHub Actions se ejecuta en cada push a `develop` y `main`.

### Casos de uso cubiertos

Los 12 casos de uso tienen escenarios Gherkin ejecutables (6 de 12 además con TDD). La cobertura se mide sobre todos sus módulos, incluidos los scrapers. Solo quedan fuera los archivos sin lógica propia (módulos de Nest, DTO, tipos, decoradores y el guard de Passport), la entrada CLI `src/scraper/run.ts` y, según el alcance, el arranque y la infraestructura de datos.

### Ciclos TDD

6 de 12 casos de uso (50 %). Los ciclos 3 a 6 y los refactors de los ciclos 2 y 4 se hicieron después de la revisión del Avance 2.

| Ciclo | Caso de uso y cambio | Rojo (`test`) | Verde (`feat`) | Refactor |
|---|---|---|---|---|
| 1 | UC12: desglose ponderado del simulador | `c9b87ed` | `aa99289` | `a4bf34c` |
| 2 | UC02: perfil del usuario (`/auth/me`) | `6418383` | `66ea6fd` | `c6bc3f6` |
| 3 | UC11: máximo 10 favoritas | `e616003` | `c42cbe6` | `b6b17e9` |
| 4 | UC01: contraseña con letra y número | `4e60651` | `7390038` | `9fe397b` |
| 5 | UC05: alternativa inexistente | `e8861d7` | `7c79831` | `732c18d` |
| 6 | UC10: diferencia de puntaje de corte | `12ed0c6` | `212b734` | `1ea7de5` |

### Evidencia

Cifras actuales: 238 pruebas de Vitest (196 unitarias y 42 de integración) y 66 escenarios BDD, todos en verde.

En `docs/evidence/` están las salidas guardadas: BDD (rojo y verde), las fases de cada ciclo TDD (`tdd-N-*.txt`), la cobertura unitaria y total, las pruebas de integración y SonarQube (resumen y capturas del Avance 2).

## Integración continua

`.github/workflows/ci.yml` ejecuta lint, compilación, pruebas unitarias y de integración con cobertura, y los escenarios Gherkin en cada pull request y en cada push a `develop` y `main`. La cobertura y el reporte de Cucumber quedan como artefacto `reports` de la ejecución.

## Calidad con SonarQube

El CI analiza el proyecto en [SonarQube Cloud](https://sonarqube.us/project/overview?id=fakeChiaki_VocaPath-backend) en cada push a `main` y en los pull requests hacia `main` (el plan gratuito no analiza otras ramas). No usa un token guardado: el CI se autentica con OIDC (*secretless analysis*, activado en la organización de SonarQube Cloud).

Para analizar en local, SonarQube corre con Docker (usa unos 3 GB de RAM):

```bash
docker compose -f docker-compose.sonar.yml up -d     # tarda ~1 min en estar listo
# abrir http://localhost:9000 (usuario inicial: admin / admin; pide cambiar la clave)
# crear un token en Mi cuenta > Seguridad y guardarlo en la variable SONAR_TOKEN
```

Para analizar, primero se genera la cobertura y luego se ejecuta el escáner (en Windows con Git Bash; en Linux o macOS se puede reemplazar `$(pwd -W)` por `$(pwd)` y quitar `MSYS_NO_PATHCONV`):

```bash
pnpm run test:cov
MSYS_NO_PATHCONV=1 docker run --rm \
  -e SONAR_HOST_URL=http://host.docker.internal:9000 -e SONAR_TOKEN="$SONAR_TOKEN" \
  -v "$(pwd -W):/usr/src" sonarsource/sonar-scanner-cli
```

La configuración del análisis está en `sonar-project.properties`: se analiza todo `src`, y las exclusiones de cobertura están comentadas ahí. El resultado vigente está en SonarQube Cloud (enlace arriba); `docs/evidence/sonar-resumen.md` conserva el análisis local del Avance 2.
