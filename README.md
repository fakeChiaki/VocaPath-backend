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
- **SonarQube** (Community, en Docker) para la calidad del código

## Requisitos

- [Node.js](https://nodejs.org/) 20 o superior
- [pnpm](https://pnpm.io/) como gestor de paquetes
- [Docker](https://www.docker.com/) (Docker Desktop en Windows/Mac) para levantar Postgres localmente

## Puesta en marcha

```bash
pnpm install                      # instalar dependencias
cp .env.example .env              # crear el archivo de entorno local
docker compose up -d              # levantar Postgres en localhost:5432
pnpm run db:migrate                # aplicar las migraciones
pnpm run db:seed                   # cargar áreas y bancos de preguntas (PAES y vocacional)
pnpm run scrape                    # scraping de universidades y carreras (DEMRE + sitios de Temuco)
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

Las credenciales de `docker-compose.yml` (usuario/clave/base `vocapath`) ya coinciden con el `DATABASE_URL` de `.env.example`.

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
pnpm run scrape         # compilar y ejecutar los scrapers de universidades y carreras (idempotente)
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
| Integración | `pnpm run test:integration` | La aplicación completa de Nest con supertest y Postgres real: flujo de autenticación y flujo de puntajes, prueba PAES, simulador, favoritas y comparador | `test/integration/*.int-spec.ts` |
| BDD | `pnpm run test:bdd` | Escenarios Gherkin de 8 casos de uso, con glue code que llama a la API real | `features/*.feature` y `features/step_definitions/` |

Cobertura: `pnpm run test:cov:unit` mide solo las unitarias y `pnpm run test:cov` suma unitarias e integración. Ambos generan `coverage/lcov.info` y un reporte HTML en `coverage/index.html`. El umbral es 70 % (líneas, ramas, funciones y sentencias) y la corrida falla si baja.

### Casos de uso cubiertos

La cobertura se mide sobre los módulos de los casos de uso implementados con BDD y TDD (8 de 12, el 67 %): UC01 Registrarse, UC02 Iniciar sesión, UC03 Cerrar sesión, UC05 Rendir prueba tipo PAES, UC06 Revisar puntajes, UC10 Comparar carreras, UC11 Gestionar favoritas y UC12 Simular postulación. Es decir `auth`, `users`, `scores`, `paes-tests`, `careers`, `favorites` y `simulator`. Quedan fuera de la medición los scrapers, el test vocacional, las fechas PAES y las universidades, además de los archivos sin lógica propia (módulos de Nest, DTO, tipos y decoradores).

### Evidencia

En `docs/evidence/` están las salidas guardadas de cada etapa: el estado rojo y verde del BDD, los dos ciclos TDD (rojo y verde de cada uno), la cobertura unitaria, las pruebas de integración y el resumen de SonarQube. El orden de los commits (`test`, `feat`, `refactor`) también queda en `git log`.

## Calidad con SonarQube

SonarQube corre en local con Docker (usa unos 3 GB de RAM):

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

La configuración del análisis está en `sonar-project.properties`: se analiza todo `src`, y la cobertura se exige sobre el ámbito implementado (las exclusiones están comentadas ahí). El último resultado, con los hallazgos corregidos, está resumido en `docs/evidence/sonar-resumen.md`.
