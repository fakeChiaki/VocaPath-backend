# SonarQube Cloud: línea base (2027-01-01)

Primer análisis (automático, antes de configurar el análisis en CI) de la rama `main`. Analiza el repositorio completo, incluidos workflows, scripts y archivos de prueba.

| Métrica | Backend | Frontend |
|---|---|---|
| Líneas de código | 17.196 | 2.927 |
| Seguridad | C (5 vulnerabilidades) | E (5 vulnerabilidades, 2 bloqueantes) |
| Fiabilidad | C (1 bug, 2 code smells) | C (2 bugs) |
| Mantenibilidad | A | A |
| Duplicación | 0,9 % | 0,0 % |
| Cobertura | sin datos | sin datos |

## Hallazgos de seguridad y fiabilidad

Backend:

- `.github/workflows/ci.yml`: contraseña en texto (base de datos efímera del CI) y action sin fijar a un commit.
- `docker-compose.yml`: contraseña en texto (base de datos local).
- `test/integration/auth-session.int-spec.ts`: contraseña de prueba (reportada dos veces).
- `test/fixtures/demre-calendario.html`: página sin `<title>`.
- `scripts/test-integration.sh`: uso de `[` en vez de `[[` (2).

Frontend:

- `cypress.config.ts` y `.github/workflows/ci.yml`: contraseña de PostgreSQL (bloqueante, 2).
- `.github/workflows/ci.yml`: contraseña en texto y actions sin fijar a un commit (2).
- `ScoresView.vue` y `CareerSearchBar.vue`: campos sin etiqueta asociada (accesibilidad).
