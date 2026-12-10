# Resumen de calidad con SonarQube (servidor local, versión 26.11 Community)

Proyecto: `Vocapath` · Comando: escáner `sonarsource/sonar-scanner-cli` con `sonar-project.properties` y `coverage/lcov.info`
(unitarias + integración). Servidor: `docker compose -f docker-compose.sonar.yml up -d` → http://localhost:9000

## Primer escaneo → escaneo final

| Métrica | Primer escaneo | Final |
|---|---|---|
| Bugs | 0 | **0** |
| Vulnerabilidades | 0 | **0** |
| Code smells | 3 (1 Blocker, 2 Major) | **0** |
| Security hotspots | 0 | **0** |
| Cobertura (ámbito implementado) | 97.4 % | **97.4 %** (líneas 100 %, ramas 92.2 %) |
| Duplicación | 8.3 % | **0.0 %** |
| Rating de mantenibilidad / seguridad / fiabilidad | A / A / A | **A / A / A** |
| Líneas de código (ncloc) | 3324 | 3259 |

Quality Gate: OK (new_duplicated_lines_density=0.0 OK, new_violations=0 OK)

## Hallazgos del primer escaneo y acciones tomadas

1. **Blocker (code smell), `test/integration/auth-flow.int-spec.ts`:** una prueba sin aserción explícita (usaba solo `.expect(401)` de supertest). Se reescribió con `expect(...)`.
2. **Major (S5852/S8786), `uautonoma-career.parser.ts` y `demre-offer.parser.ts`:** expresiones regulares con rendimiento superlineal por retroceso. Se simplificaron; la normalización de nombres pasó a usar `indexOf` y quedó cubierta por una prueba con paréntesis sin cerrar.
3. **Duplicación 8.3 %:** (a) ~150 líneas repetidas en el método `run()` de los 5 scrapers de carreras → se extrajo `recordScrapeRun` (`src/scraper/scrape-run.ts`, con pruebas); (b) 166 líneas en `src/database/seed.ts` (bancos de preguntas con estructura repetida, datos y no lógica) → se excluyó del análisis de duplicación (`sonar.cpd.exclusions`).

## Criterios de la pauta

- 0 Bugs/Vulnerabilities Blocker/Critical: **cumple** (0 bugs, 0 vulnerabilidades).
- Duplicaciones ≤ 3 %: **cumple** (0.0 %).
- Cobertura del código nuevo ≥ 70 %: **cumple** (97.4 % sobre el ámbito implementado; en el primer análisis todo el código es "nuevo").
