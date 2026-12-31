# Resumen de calidad con SonarQube (servidor local, versión 26.11 Community)

Comando: escáner `sonarsource/sonar-scanner-cli` con `sonar-project.properties` y `coverage/lcov.info`
(unitarias + integración). Servidor: `docker compose -f docker-compose.sonar.yml up -d` → http://localhost:9000

## Entrega corregida: proyecto `Vocapath-milestone-2`

Para medir el código nuevo del Avance 2 se analizaron dos versiones:

- **1.0 (línea base):** commit `eb59946`, el último anterior al Avance 2. La fecha del análisis se fijó manualmente (`sonar.projectDate=2026-11-10`).
- **2.0:** código actual, con `-Dsonar.projectKey=Vocapath-milestone-2 -Dsonar.projectVersion=2.0`.

| Métrica | Código nuevo (desde 1.0) | Global |
|---|---|---|
| Cobertura (ámbito implementado) | **100 %** (53 líneas, 34 condiciones) | **100 %** (285 líneas, 131 condiciones) |
| Duplicación | **0.0 %** (2891 líneas) | **0.0 %** |
| Bugs / Vulnerabilidades / Code smells | **0 problemas nuevos** | **0 / 0 / 0** |
| Security hotspots | 0 | 0 |

Quality Gate: **Passed**. Capturas: `Sonar-nuevo.png` (código nuevo) y `Sonar-total.png` (global).

La cobertura, nueva y global, no incluye los archivos excluidos en `sonar-project.properties`. Además, 10 ramas que genera el
compilador en los decoradores `@Controller` e `@Injectable` se excluyeron con comentarios `v8 ignore` (antes, ramas
unitarias: 92.71 %, 140/151).

Un hallazgo apareció en este análisis: **Major (S8786)** en la expresión regular de la contraseña
(`register.dto.ts`), corregido en el commit `9fe397b`.

## Primera entrega (proyecto `Vocapath`): primer escaneo → escaneo final

| Métrica | Primer escaneo | Final |
|---|---|---|
| Bugs | 0 | 0 |
| Vulnerabilidades | 0 | 0 |
| Code smells | 3 (1 Blocker, 2 Major) | 0 |
| Security hotspots | 0 | 0 |
| Cobertura (ámbito implementado) | 97.4 % | 97.4 % (líneas 100 %, ramas 92.2 %) |
| Duplicación | 8.3 % | 0.0 % |
| Líneas de código (ncloc) | 3324 | 3259 |

## Hallazgos del primer escaneo y acciones tomadas

1. **Blocker (code smell), `test/integration/auth-flow.int-spec.ts`:** una prueba sin aserción explícita (usaba solo `.expect(401)` de supertest). Se reescribió con `expect(...)`.
2. **Major (S5852/S8786), `uautonoma-career.parser.ts` y `demre-offer.parser.ts`:** expresiones regulares con rendimiento superlineal por retroceso. Se simplificaron; la normalización de nombres pasó a usar `indexOf` y quedó cubierta por una prueba con paréntesis sin cerrar.
3. **Duplicación 8.3 %:** (a) ~150 líneas repetidas en el método `run()` de los 5 scrapers de carreras → se extrajo `recordScrapeRun` (`src/scraper/scrape-run.ts`, con pruebas); (b) 166 líneas en `src/database/seed.ts` (bancos de preguntas con estructura repetida, datos y no lógica) → se excluyó del análisis de duplicación (`sonar.cpd.exclusions`).

## Criterios de la pauta

- 0 Bugs/Vulnerabilities Blocker/Critical: **cumple** (0 bugs, 0 vulnerabilidades).
- Duplicaciones ≤ 3 %: **cumple** (0.0 %).
- Cobertura del código nuevo ≥ 70 %: **cumple** (100 % sobre 53 líneas nuevas del ámbito implementado).
