"""Genera el informe del Foro 10 (HTML y PDF) a partir de results/metrics.json.

Uso (desde la raíz del backend):  python perf-tests/build_report.py [ruta_del_pdf]
Requiere Microsoft Edge o Google Chrome para imprimir el PDF.
"""

import html
import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

PERF = Path(__file__).resolve().parent
RESULTS = PERF / "results"
REPORT = PERF / "report"
PDF_NAME = "Reporte_Foro10_Carga_y_Estres_VocaPath.pdf"
M = json.loads((RESULTS / "metrics.json").read_text(encoding="utf-8"))


def n(value, decimals=0):
    """Número con formato chileno: 12.345,6"""
    text = f"{value:,.{decimals}f}"
    return text.replace(",", "·").replace(".", ",").replace("·", ".")


def ms(value):
    return n(value, 1 if value < 100 else 0)


def table(header, rows, cls=""):
    head = "".join(f"<th>{h}</th>" for h in header)
    body = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in row) + "</tr>" for row in rows)
    return f'<table class="{cls}"><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>'


STAT_HEAD = ["Peticiones", "Mín", "Prom", "Med", "p90", "p95", "Máx", "RPS", "% error"]


def stat_cells(s):
    return [n(s["n"]), ms(s["min"]), ms(s["avg"]), ms(s["med"]), ms(s["p90"]), ms(s["p95"]), ms(s["max"]),
            n(s["rps"], 1), n(s["errors_pct"], 2)]


def figure(name, caption):
    return (f'<figure><img src="../results/charts/{name}.png" alt="{html.escape(caption)}">'
            f"<figcaption>{caption}</figcaption></figure>")


def snippet(file, start, end, caption):
    """Extrae un fragmento real del código, desde la línea que contiene `start` hasta la que contiene `end`."""
    lines = (PERF / file).read_text(encoding="utf-8").splitlines()
    first = next(i for i, line in enumerate(lines) if start in line)
    last = next(i for i in range(first, len(lines)) if end in lines[i])
    code = html.escape("\n".join(lines[first:last + 1]))
    return f'<div class="code"><p class="codecap">perf-tests/{file} · {caption}</p><pre>{code}</pre></div>'


def build_html() -> str:
    load, stress, cap = M["load"], M["stress"], M["capacity"]
    res, conc, ab = M["resilience"], M["concurrency"], M["ab"]
    steps = {s["label"]: s for s in stress["steps"]}
    recovery = stress["steps"][-1]
    total_requests = load["overall"]["n"] + stress["overall"]["n"]
    conc_total = conc["creados"] + conc["error_500"] + conc["rechazados"]
    lr = load["kinds"]["read"]
    se = stress["endpoints"]

    kind_names = {"read": "Lecturas (GET)", "write": "POST /paes-tests/attempts", "login": "POST /auth/login"}
    kind_rows = lambda suite: [["<b>Todas</b>", *stat_cells(suite["overall"])]] + [
        [kind_names[k], *stat_cells(suite["kinds"][k])] for k in ("read", "login", "write")]
    endpoint_rows = lambda suite: [[f"<code>{k}</code>", *stat_cells(v)]
                                   for k, v in sorted(suite["endpoints"].items(), key=lambda kv: -kv[1]["p90"])]

    phase_rows = [[label, n(p["all"]["rps"]), ms(p["read"]["p90"]), ms(p["read"]["p95"]), ms(p["login"]["p90"]),
                   n(p["all"]["errors_pct"], 2), n(100 * p["res"]["elu"]), n(p["res"]["api_cpu"])]
                  for label, p in load["phases"].items()]
    step_rows = [[s["label"] if i == len(stress["steps"]) - 1 else n(s["vus"]), n(s["all"]["rps"]),
                  ms(s["read"]["p90"]), ms(s["read"]["p95"]), ms(s["login"]["p90"]), n(s["all"]["errors_pct"], 2),
                  n(100 * s["res"]["elu"]), n(s["res"]["api_cpu"]), n(s["res"]["system_cpu"])]
                 for i, s in enumerate(stress["steps"])]

    cap_names = [("careers", "GET /careers (200 carreras)"), ("search", "GET /careers?search="),
                 ("detail", "GET /careers/:id"), ("compare", "GET /careers/compare"),
                 ("simulator", "GET /simulator/:careerId"), ("dates", "GET /paes-dates"),
                 ("login", "POST /auth/login (4 hilos)"), ("login-threadpool12", "POST /auth/login (12 hilos)"),
                 ("detail-pool30", "GET /careers/:id (pool 30)"), ("simulator-pool30", "GET /simulator (pool 30)"),
                 ("detail-maxurl", "GET /careers/:id (<code>?max=30</code> en la URL)")]
    cap_rows = [[label, n(cap[k]["rps"]), ms(cap[k]["p90"]), n(cap[k]["api_cpu"]), n(100 * cap[k]["elu"]),
                 n(cap[k]["connections"])] for k, label in cap_names]

    ab_names = [("base", "Base (código actual)"), ("pool30", "Pool de 30 conexiones"),
                ("jwt-sin-consulta", "JwtStrategy sin consulta a la BD"),
                ("cluster4", "4 procesos, reparto del sistema operativo"),
                ("cluster4-rr", "4 procesos, round-robin")]
    ab_rows = [[label, n(ab[k]["all"]["rps"]), ms(ab[k]["read"]["p90"]), ms(ab[k]["login"]["p90"]),
                n(ab[k]["all"]["errors_pct"], 2), n(ab[k]["api_cpu"])] for k, label in ab_names]
    gain = lambda k: 100 * (ab[k]["all"]["rps"] / ab["base"]["all"]["rps"] - 1)

    css = """
@page { size: letter; margin: 22mm 22mm 20mm; @bottom-center { content: counter(page); font: 8pt 'Segoe UI'; color: #666; } }
@page :first { @bottom-center { content: ''; } }
* { box-sizing: border-box; }
body { font: 9.6pt/1.5 Poppins, 'Segoe UI', Arial, sans-serif; color: #111; margin: 0; }
p, li { text-align: justify; }
h1 { font-size: 13.5pt; border-bottom: 1.2px solid #2e5395; padding-bottom: 5px; margin: 20px 0 10px; break-after: avoid; }
h2 { font-size: 11pt; margin: 16px 0 6px; break-after: avoid; }
h3 { font-size: 9.8pt; margin: 12px 0 4px; break-after: avoid; }
.cover { height: 233mm; display: flex; flex-direction: column; justify-content: center; text-align: center; break-after: page; }
.cover .box { border-top: 1px solid #888; border-bottom: 1px solid #888; padding: 18px 0; }
.cover .title { font-size: 20pt; font-weight: 700; line-height: 1.3; }
.cover .sub { font-size: 12.5pt; margin: 8px 0 14px; }
.cover p { text-align: center; }
table { border-collapse: collapse; width: 100%; margin: 8px 0 10px; font-size: 8.4pt; line-height: 1.35; }
th { background: #2e5395; color: #fff; text-align: left; font-weight: 600; }
th, td { border: 1px solid #222; padding: 3.5px 5px; vertical-align: top; }
tr { break-inside: avoid; }
table.num { font-size: 7.6pt; }
table.num td:not(:first-child), table.num th:not(:first-child) { text-align: right; padding-left: 3px; padding-right: 3px; }
table.num code { font-size: 6.9pt; white-space: nowrap; }
figure { margin: 8px 0 12px; break-inside: avoid; text-align: center; }
figure img { max-width: 100%; max-height: 205mm; }
figcaption { font-size: 8pt; color: #555; margin-top: 2px; }
code { font-family: Consolas, monospace; font-size: 8.6pt; }
.code { break-inside: avoid; margin: 8px 0; }
.codecap { font-size: 8pt; color: #555; margin: 0 0 2px; text-align: left; }
pre { background: #f5f6f8; border: 1px solid #d5d8de; border-radius: 3px; padding: 7px 9px; font: 7.4pt/1.4 Consolas, monospace; white-space: pre-wrap; margin: 0; }
.break { break-before: page; }
"""

    mix = table(["Acción (caso de uso)", "Peticiones", "Peso"], [
        ["Explorar carreras (UC08)", "<code>GET /careers</code> (completo, búsqueda o por universidad) y <code>GET /careers/:id</code>", "40 %"],
        ["Comparar (UC10)", "<code>GET /careers/compare</code>", "15 %"],
        ["Simular postulación (UC06, UC12)", "<code>GET /scores</code> y <code>GET /simulator/:careerId</code>", "15 %"],
        ["Consultar información (UC07, UC09)", "<code>GET /paes-dates</code> y <code>GET /universities</code>", "10 %"],
        ["Rendir prueba PAES (UC05)", "<code>GET /paes-tests/questions</code> y <code>POST /paes-tests/attempts</code>", "10 %"],
        ["Iniciar sesión (UC02)", "<code>POST /auth/login</code>", "10 %"],
    ])

    summary = table(["Pregunta", "Resultado medido"], [
        ["¿Se cumple RNF01 con la carga esperada (200 a 500 usuarios)?",
         f"<b>Sí.</b> p90 de lecturas de {ms(lr['p90'])} ms; {n(load['overall']['errors_pct'], 2)} % de errores en {n(load['overall']['n'])} peticiones."],
        ["¿Hasta dónde se cumple RNF01 bajo estrés?",
         f"Hasta 1.500 usuarios (p90 de {ms(steps['1500']['read']['p90'])} ms). Con 2.000 sube a {ms(steps['2000']['read']['p90'])} ms."],
        ["¿Cuál es la capacidad máxima?",
         f"Cerca de {n(steps['1500']['all']['rps'])} peticiones por segundo con un proceso de API."],
        ["¿Aparecen errores HTTP al saturar?",
         f"No: {n(stress['overall']['errors_pct'], 2)} % en {n(stress['overall']['n'])} peticiones. El sistema se vuelve lento, no falla."],
        ["¿Se recupera al bajar la carga?",
         f"Sí: el p90 vuelve bajo 300 ms en {n(stress['recovery_s'])} s, sin reiniciar nada."],
        ["¿Hay defectos funcionales bajo concurrencia?",
         f"<b>Sí.</b> {n(conc['error_500'])} de {n(conc_total)} envíos simultáneos del mismo ensayo respondieron 500."],
    ])

    body = f"""
<section class="cover"><div class="box">
<div class="title">VocaPath: Pruebas de Carga y Estrés</div>
<div class="sub">Foro 10: Implementación de pruebas de carga y estrés</div>
<p>Carlos Cienfuegos | Carlos Moris | Cristopher Gallegos | Julio Contreras | Sebastián Ávila</p>
</div>
<p style="margin-top:26px">ICC735 - Pruebas de Software<br>Profesor: Mg. Oscar Aguayo Benzan<br>
Universidad de La Frontera, Departamento de Ciencias de la Computación e Informática<br>Temuco, diciembre de 2026</p>
</section>

<h1>1. Introducción</h1>
<h2>1.1 Objetivo</h2>
<p>Medir con Grafana k6 el comportamiento del backend de VocaPath bajo la demanda esperada y por encima de ella,
verificar los requisitos RNF01 (p90 de las lecturas igual o inferior a 300 ms) y RNF04 (errores HTTP explícitos y
operaciones transaccionales consistentes) del SRS 4.0, localizar los cuellos de botella y proponer cambios respaldados
por mediciones.</p>
<p>Siguiendo la cátedra, la <b>prueba de carga</b> evalúa el tiempo de respuesta y el uso de recursos con la carga
prevista, mientras que la <b>prueba de estrés</b> aumenta la carga hasta degradar el sistema para ubicar su punto de
ruptura y observar si se recupera.</p>
<h2>1.2 Resumen de resultados</h2>
{summary}
<h2>1.3 Entorno de pruebas</h2>
{table(["Componente", "Detalle"], [
    ["Equipo", "AMD Ryzen 5 9600X (6 núcleos, 12 hilos), 31 GB de RAM, Windows 11 Pro (compilación 26300)"],
    ["API", "NestJS 12.4.1 sobre Node.js 24.15.0, compilada (<code>node dist/main.js</code>), <code>NODE_ENV=production</code>, un proceso"],
    ["Base de datos", "PostgreSQL 17.12 en Docker Desktop 29.9.2 (contenedor dedicado, puerto 5433, configuración por defecto)"],
    ["Acceso a datos", "Drizzle ORM 0.45.4 con postgres.js 3.4.9, pool por defecto de 10 conexiones"],
    ["Generador de carga", "Grafana k6 2.4.0, en el mismo equipo, por HTTP local"],
    ["Código evaluado", "Repositorio VocaPath-backend, commit <code>2350349</code>, sin modificaciones en <code>src/</code>"],
])}
<p>k6, la API y la base de datos comparten el equipo, que además mostraba cerca de un 23 % de CPU ocupada por otros
procesos antes de empezar. Las cifras sirven para comparar escenarios y encontrar cuellos de botella; no predicen la
capacidad de un servidor de producción.</p>

<h1>2. Diseño de las pruebas</h1>
<h2>2.1 Casos de uso y endpoints seleccionados</h2>
{table(["Caso de uso", "Endpoint", "Por qué se probó"], [
    ["UC02 Iniciar sesión", "<code>POST /auth/login</code>", "Compara la contraseña con bcrypt (costo 10), la operación más cara en CPU, e inserta un refresh token."],
    ["UC08 y UC10 Catálogo", "<code>GET /careers</code>, <code>/careers/:id</code>, <code>/careers/compare</code>", "Lecturas más frecuentes; el listado completo no está paginado."],
    ["UC05 Prueba PAES", "<code>GET /paes-tests/questions</code>, <code>POST /paes-tests/attempts</code>", "Principal escritura del sistema, con transacción de varias tablas (RNF04)."],
    ["UC12 Simulador", "<code>GET /simulator/:careerId</code>", "Encadena consultas de carrera y puntajes y calcula el ponderado."],
    ["UC06, UC07, UC09", "<code>GET /scores</code>, <code>/paes-dates</code>, <code>/universities</code>", "Lecturas livianas que completan el recorrido de un estudiante."],
])}
<p>Salvo la autenticación, todas las rutas exigen un access token JWT. Además, <code>JwtStrategy</code> consulta al
usuario en la base de datos en cada petición, un detalle que resultó relevante. No se probaron registro (UC01), cierre
de sesión (UC03), test vocacional (UC04) ni favoritas (UC11).</p>

<h2>2.2 Modelo de usuario</h2>
<p>Cada usuario virtual (VU) inicia sesión al comenzar, usa su propia cuenta y repite acciones elegidas al azar con los
pesos siguientes, con pausas de 1 a 3 segundos que simulan el tiempo de lectura.</p>
{mix}
<p>El SRS no fija una meta de usuarios simultáneos. El equipo asumió <b>200 usuarios como carga normal</b> y
<b>500 como pico</b>, el orden de magnitud del ejemplo visto en cátedra.</p>

<h2>2.3 Datos de prueba</h2>
<p>Los datos son <b>sintéticos y deterministas</b> (<code>perf-tests/seed-perf.mjs</code>): 5 universidades, 200
carreras, 3.000 cuentas con sus siete puntajes, 10 fechas y las 24 preguntas PAES del seed del proyecto. El listado
completo de carreras pesa unos 215 KB.</p>

<h2>2.4 Escenarios y criterios</h2>
{table(["Prueba", "Etapas", "Duración"], [
    ["Carga", "Subida a 200 VUs (1 min), meseta (3 min), subida a 500 (1 min), meseta (3 min), bajada a 0 (1 min)", "9 min"],
    ["Estrés", "Escalones de 500, 1.000, 1.500, 2.000, 2.500 y 3.000 VUs (20 s de subida y 70 s de meseta cada uno); bajada a 200 VUs y 2 min de observación", "11 min 20 s"],
    ["Capacidad por endpoint", "Un endpoint aislado, 50 VUs sin pausas", "20 s cada uno"],
    ["Resiliencia", "30 VUs; PostgreSQL se detiene durante 20 s", "110 s"],
    ["Concurrencia", "10 VUs envían 30 veces cada uno el mismo ensayo desde la misma cuenta", "pocos segundos"],
    ["Comparación A/B", "Subida a 2.000 VUs (30 s) y meseta (60 s) contra variantes del servidor", "90 s cada una"],
])}
<p>Umbrales declarados en k6: p90 de lecturas igual o inferior a 300 ms (RNF01), peticiones fallidas bajo 1 % y más de
99 % de verificaciones de código HTTP correctas. Además de las métricas de k6 se registraron cada segundo la CPU y
memoria del proceso, la utilización del <i>event loop</i> (mediante una sonda precargada con <code>node --import</code>,
sin tocar la aplicación) y las conexiones a PostgreSQL.</p>

<h2>2.5 Fragmentos del código k6</h2>
{snippet("load-test.js", "export const options", "setupTimeout", "etapas de la prueba de carga")}
{snippet("lib/common.js", "// RNF01: p90", "  return result;", "umbrales basados en el SRS")}
{snippet("lib/common.js", "// Una \"acción\" de un estudiante", "  think(pause);", "mezcla de acciones del estudiante")}
{snippet("stress-test.js", "export const STEPS", "stages.push({ duration: '2m'", "escalones y recuperación de la prueba de estrés")}

<h1 class="break">3. Resultados</h1>
<p>Latencias en milisegundos; RPS son peticiones por segundo. Se excluyen las dos peticiones de preparación de k6.</p>
<h2>3.1 Prueba de carga</h2>
{table(["Grupo", *STAT_HEAD], kind_rows(load), "num")}
{table(["Etapa", "RPS", "p90 lect.", "p95 lect.", "p90 login", "% error", "Event loop %", "CPU API %"], phase_rows, "num")}
<p>La CPU de la API se expresa respecto de un núcleo (100 % es un núcleo completo). k6 terminó con todos los umbrales
cumplidos y las {n(load['overall']['n'])} verificaciones correctas. Al pasar de 200 a 500 usuarios el rendimiento creció
en proporción y la latencia casi no cambió, así que con esta demanda el sistema no muestra saturación.</p>
{figure("carga_latencia", "Figura 1. Carga: usuarios virtuales y latencia a lo largo del tiempo.")}
{figure("carga_throughput", "Figura 2. Carga: peticiones por segundo y tasa de errores.")}
<h3>Detalle por endpoint</h3>
{table(["Endpoint", *STAT_HEAD], endpoint_rows(load), "num")}
{figure("carga_endpoints", "Figura 3. Carga: p90 y p95 por endpoint.")}
{figure("carga_recursos", "Figura 4. Carga: consumo de recursos.")}

<h2>3.2 Prueba de estrés</h2>
{table(["VUs", "RPS", "p90 lect.", "p95 lect.", "p90 login", "% error", "Event loop %", "CPU API %", "CPU equipo %"], step_rows, "num")}
<p>Cada fila resume los últimos 60 segundos de la meseta del escalón. El rendimiento crece hasta unos
{n(steps['1500']['all']['rps'])} RPS con 1.500 usuarios y desde ahí queda plano: los usuarios adicionales solo agregan
espera. El incumplimiento de RNF01 aparece entre 1.500 y 2.000 usuarios. k6 terminó con código 99 (umbrales
incumplidos), que es el resultado esperado de una prueba de estrés.</p>
{figure("estres_latencia", "Figura 5. Estrés: usuarios virtuales y latencia a lo largo del tiempo.")}
{figure("estres_throughput", "Figura 6. Estrés: peticiones por segundo y tasa de errores.")}
{figure("estres_escalones", "Figura 7. Estrés: rendimiento, latencia y event loop según el escalón.")}
{figure("estres_recursos", "Figura 8. Estrés: consumo de recursos.")}
<h3>Totales de la prueba de estrés</h3>
{table(["Grupo", *STAT_HEAD], kind_rows(stress), "num")}
{table(["Endpoint", *STAT_HEAD], endpoint_rows(stress), "num")}
{figure("estres_endpoints", "Figura 9. Estrés: p90 y p95 por endpoint.")}
<h3>Punto de ruptura y recuperación</h3>
<p>Hasta 3.000 usuarios no hubo caídas ni respuestas de error: la ruptura es de <b>latencia</b>, no de disponibilidad.
Al bajar a 200 usuarios, el p90 de lecturas volvió bajo 300 ms en {n(stress['recovery_s'])} segundos y en el último
minuto fue de {ms(recovery['read']['p90'])} ms. La memoria del proceso subió hasta {n(steps['3000']['res']['rss_mb'])} MB y
seguía en {n(recovery['res']['rss_mb'])} MB durante la recuperación; una prueba de esta duración no permite distinguir
entre memoria retenida por Node.js y una fuga.</p>

<h2>3.3 Pruebas complementarias</h2>
<h3>Capacidad por endpoint</h3>
{figure("capacidad_endpoints", "Figura 10. Capacidad máxima de cada endpoint aislado.")}
{table(["Escenario", "RPS", "p90 (ms)", "CPU API %", "Event loop %", "Conexiones"], cap_rows, "num")}
<h3>Caída de la base de datos (RNF04)</h3>
{figure("resiliencia", "Figura 11. Respuestas y latencia con PostgreSQL detenido durante 20 segundos.")}
<p>De {n(res['total'])} peticiones fallaron {n(res['failed'])}, todas con código 500. La API no se cayó y volvió a
responder correctamente unos {n(res['last_error_after_restart_s'])} segundos después de restablecer la base. Hubo pocos
errores porque la mayoría de las peticiones quedó esperando, con tiempos de hasta {n(res['max_ms'] / 1000)} segundos.</p>
<h3>Envíos simultáneos del mismo ensayo</h3>
{table(["Envíos", "Aceptados (201)", "Error 500", "Violación de unicidad", "Violación de llave foránea"],
       [[n(conc_total), n(conc['creados']), n(conc['error_500']), n(conc['unicidad']), n(conc['llave_foranea'])]], "num")}

<h1 class="break">4. Análisis crítico</h1>
<h2>4.1 ¿Qué salió bien?</h2>
<ul>
<li><b>RNF01 se cumple con holgura en carga nominal y pico.</b> El p90 de lecturas fue {ms(lr['p90'])} ms, unas
{n(300 / lr['p90'])} veces menor que el límite, y ningún endpoint de lectura superó
{ms(max(v['p90'] for k, v in load['endpoints'].items() if k.startswith('GET')))} ms de p90.</li>
<li><b>Estabilidad.</b> Cero peticiones fallidas en las {n(total_requests)} de las pruebas de carga y estrés.</li>
<li><b>Degradación gradual y recuperación automática.</b> Al saturar, la API encola en vez de caerse y se recupera sola.</li>
<li><b>Consistencia con usuarios distintos.</b> Al revisar la base tras las pruebas (más de 10.000 intentos PAES) no se
encontraron intentos con respuestas incompletas ni puntajes que no reflejaran el último intento.</li>
<li><b>El login no bloquea el resto.</b> bcrypt se ejecuta en el <i>threadpool</i> de libuv, fuera del hilo principal. En
la carga, el p90 de login fue {ms(load['kinds']['login']['p90'])} ms y las lecturas siguieron en milisegundos.</li>
<li><b>Errores HTTP explícitos (RNF04).</b> Con la base detenida la API respondió 500, sin devolver éxitos falsos.</li>
</ul>

<h2>4.2 ¿Qué salió mal?</h2>
<h3>a) El hilo principal de Node.js es el cuello de botella</h3>
<p>Con 2.000 usuarios el <i>event loop</i> estuvo ocupado un {n(100 * steps['2000']['res']['elu'])} % del tiempo y el p90
de lecturas llegó a {ms(steps['2000']['read']['p90'])} ms ({ms(steps['3000']['read']['p90'])} ms con 3.000). El equipo
usaba cerca del {n(steps['2000']['res']['system_cpu'])} % de su CPU y las 10 conexiones del pool nunca estuvieron todas
activas: el límite es el único proceso de la API, no la máquina ni PostgreSQL.</p>
<h3>b) Cada consulta secuencial multiplica la espera</h3>
<p>En la prueba de estrés, las lecturas que hacen dos consultas (la del JWT y la propia) tuvieron un p90 cercano a
{n(se['GET /careers/:id']['p90'] / 1000, 2)} s; el simulador, con tres, llegó a
{n(se['GET /simulator/:careerId']['p90'] / 1000, 2)} s; y el envío del ensayo, con cuatro turnos de conexión, a
{n(se['POST /paes-tests/attempts']['p90'] / 1000, 2)} s. La proporción (1, 1,5 y 2) indica que bajo saturación cada ida a
la base obliga a la petición a volver a hacer fila.</p>
<h3>c) El listado de carreras es la lectura más cara</h3>
<p><code>GET /careers</code> devuelve las 200 carreras con todos sus campos (215 KB). Aislado soporta
{n(cap['careers']['rps'])} RPS, contra {n(cap['search']['rps'])} cuando filtra y {n(cap['detail']['rps'])} para una ficha.
Solo el campo <code>profile</code> ocupa cerca de un 37 % de la respuesta.</p>
<h3>d) bcrypt limita las ráfagas de inicio de sesión</h3>
<p>Aislado, el endpoint de login no pasa de {n(cap['login']['rps'])} por segundo, con los 4 hilos del <i>threadpool</i> al
máximo. En la mezcla de las pruebas no fue el límite (se pidieron cerca de {n(steps['2000']['login']['rps'])} por segundo), pero un
curso completo entrando a la vez, o un atacante, sí lo alcanzaría. No hay <i>rate limiting</i>.</p>
<h3>e) Defecto de concurrencia al registrar un ensayo</h3>
<p>{n(conc['error_500'])} de {n(conc_total)} envíos simultáneos fallaron con 500. En
<code>src/paes-tests/paes-tests.service.ts</code> el intento se reemplaza con borrar e insertar, de modo que dos
transacciones simultáneas chocan con la restricción única. Además, <code>upsertFromAttempt</code> (línea 107) se ejecuta
<b>fuera</b> de la transacción: otra petición puede borrar el intento antes y provocar la violación de llave foránea. Esto
contradice RNF04, que exige registrar un intento dentro de una transacción. La prueba es extrema, pero un doble clic o
un reintento de red basta para activar el problema.</p>
<h3>f) Fallas lentas y poco informativas</h3>
<p>Sin base de datos, hubo peticiones que esperaron {n(res['max_ms'] / 1000)} segundos y las fallidas recibieron un 500
genérico. postgres.js espera hasta 30 segundos para conectar y el proyecto no define otro límite.</p>
<h3>g) Deudas que crecerán con los datos</h3>
<ul>
<li><code>users.service.ts</code> busca por <code>lower(email)</code> sin índice sobre esa expresión: recorre la tabla
(1,08 ms con 3.000 usuarios; 0,07 ms con índice).</li>
<li><code>paes_attempt_answers.attempt_id</code> no tiene índice (1,83 ms con 49.408 filas; 0,07 ms con índice).</li>
<li>Nada purga <code>refresh_tokens</code>: la sesión de pruebas dejó 36.453 filas (11 MB).</li>
</ul>

<h2>4.3 ¿Hay algo que modificar?</h2>
<p>Antes de recomendar se midieron variantes a 2.000 usuarios sobre copias temporales del código compilado, sin tocar
<code>src/</code>. Cada variante se ejecutó una vez.</p>
{figure("ab_variantes", "Figura 12. Comparación A/B a 2.000 usuarios virtuales.")}
{table(["Variante", "RPS", "p90 lect. (ms)", "p90 login (ms)", "% error", "CPU API %"], ab_rows, "num")}
<ul>
<li><b>Varios procesos</b> es lo que más ayuda: con round-robin el p90 baja de {ms(ab['base']['read']['p90'])} a
{ms(ab['cluster4-rr']['read']['p90'])} ms y el rendimiento sube {n(gain('cluster4-rr'))} %, hasta casi agotar la CPU del
equipo. En Windows, <code>node:cluster</code> no reparte por turnos por defecto y la mejora fue nula.</li>
<li><b>Quitar la consulta del JWT</b> reduce el p90 a {ms(ab['jwt-sin-consulta']['read']['p90'])} ms (+{n(gain('jwt-sin-consulta'))} % de
rendimiento) sin agregar infraestructura.</li>
<li><b>Agrandar el pool no sirve hoy</b>: con 30 conexiones el resultado es prácticamente igual al actual.</li>
</ul>

<h3>Propuestas priorizadas</h3>
{table(["Prioridad", "Cambio propuesto", "Archivo", "Efecto esperado o medido"], [
    ["1", "Registrar intento, respuestas y puntaje en <b>una sola transacción</b>, con <code>onConflictDoUpdate</code> en lugar de borrar e insertar.", "<code>paes-tests.service.ts</code>, <code>scores.service.ts</code>", "Debe eliminar los 500 por concurrencia y cumplir RNF04."],
    ["2", "Ejecutar varios procesos o réplicas (cluster, PM2 o contenedores tras un proxy) y dejar el cron del scraper en uno solo.", "<code>main.ts</code>, <code>scraper-runner.service.ts</code>", f"p90 de {ms(ab['base']['read']['p90'])} a {ms(ab['cluster4-rr']['read']['p90'])} ms a 2.000 usuarios."],
    ["3", "No consultar al usuario en cada petición: usar los datos del token o una caché de pocos segundos.", "<code>auth/strategies/jwt.strategy.ts</code>", f"p90 a {ms(ab['jwt-sin-consulta']['read']['p90'])} ms. Un usuario eliminado conservaría acceso mientras dure la caché o el token (máximo 15 min)."],
    ["4", "Paginar <code>GET /careers</code>, omitir <code>profile</code> en el listado y cachear el catálogo, invalidando tras el scraping.", "<code>careers.service.ts</code>, <code>careers.controller.ts</code>", f"No medido; filtrar ya multiplica la capacidad por {n(cap['search']['rps'] / cap['careers']['rps'], 1)}."],
    ["5", "Fijar <code>connect_timeout</code> y <code>statement_timeout</code> de pocos segundos y responder 503 con <code>Retry-After</code> mediante un filtro de excepciones.", "<code>database.module.ts</code>, <code>app.setup.ts</code>", "No medido; evita esperas de decenas de segundos."],
    ["6", "Limitar intentos de login (<code>@nestjs/throttler</code>) y subir <code>UV_THREADPOOL_SIZE</code>. Mantener bcrypt en costo 10, el mínimo que recomienda OWASP.", "<code>auth.controller.ts</code>, entorno", f"Login aislado de {n(cap['login']['rps'])} a {n(cap['login-threadpool12']['rps'])} RPS con 12 hilos."],
    ["7", "Crear los índices faltantes y purgar tokens vencidos.", "<code>database/schema/</code>, migración", "Consultas de 1 a 2 ms bajan a 0,07 ms."],
])}
<div class="code"><p class="codecap">Propuesta 1 (no aplicada ni probada): src/paes-tests/paes-tests.service.ts</p><pre>const attempt = await this.db.transaction(async (tx) =&gt; {{
  const [saved] = await tx.insert(paesAttempts)
    .values({{ userId, subject: dto.subject, mencion: dto.mencion, score, correctCount, totalCount }})
    .onConflictDoUpdate({{ // bloquea la fila: los envíos simultáneos se procesan en orden
      target: [paesAttempts.userId, paesAttempts.subject, paesAttempts.mencion],
      set: {{ score, correctCount, totalCount, createdAt: new Date() }},
    }})
    .returning();
  await tx.delete(paesAttemptAnswers).where(eq(paesAttemptAnswers.attemptId, saved.id));
  await tx.insert(paesAttemptAnswers).values(
    dto.answers.map((a) =&gt; ({{ attemptId: saved.id, questionId: a.questionId, selectedIndex: a.selectedIndex }})));
  // upsertFromAttempt debe aceptar la transacción como último argumento
  await this.scoresService.upsertFromAttempt(userId, dto.subject, score, saved.id, tx);
  return saved;
}});</pre></div>
<p>Si en el futuro se ajusta el pool, debe hacerse en el código (<code>postgres(url, {{ max: Number(valor) }})</code>). Escribir
<code>?max=30</code> en <code>DATABASE_URL</code> dejó <b>una sola conexión</b>, porque postgres.js recibe el valor como
texto, y el rendimiento cayó de {n(cap['detail']['rps'])} a {n(cap['detail-maxurl']['rps'])} RPS.</p>

<h1>5. Limitaciones</h1>
<ul>
<li>Todo corrió en un solo equipo con Windows; no hay latencia de red ni HTTPS.</li>
<li>Los datos son sintéticos. Un catálogo de otro tamaño cambiaría el resultado de <code>GET /careers</code>.</li>
<li>Los 200 y 500 usuarios son un supuesto del equipo; la mezcla de acciones no proviene de analítica real.</li>
<li>Cada escenario se ejecutó una vez y no hubo prueba de larga duración (<i>soak</i>).</li>
</ul>

<h1>6. Conclusiones</h1>
<p>El backend de VocaPath cumple RNF01 con amplio margen para la demanda que el equipo estima y soportó 3.000 usuarios
virtuales sin errores HTTP, aunque fuera del tiempo exigido desde algún punto entre 1.500 y 2.000. El límite está en
ejecutar un solo proceso y en las consultas que se repiten en cada petición, ambos corregibles sin rediseñar la
arquitectura. El hallazgo más urgente no es de rendimiento sino de consistencia: el registro de ensayos PAES falla ante
envíos simultáneos y debe corregirse primero.</p>

<h2>Anexo: cómo reproducir</h2>
<p>Los scripts, datos y resultados están en <code>perf-tests/</code> del repositorio; el archivo <code>README.md</code> de
esa carpeta indica la preparación. Ejecución:</p>
<pre>python perf-tests/run.py capacity
python perf-tests/run.py load
python perf-tests/run.py stress
python perf-tests/run.py resilience
python perf-tests/run.py concurrency
python perf-tests/run.py ab
python perf-tests/analyze.py
python perf-tests/build_report.py</pre>
"""
    return f'<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>VocaPath: Pruebas de Carga y Estrés</title><style>{css}</style></head><body>{body}</body></html>'


def find_browser() -> str:
    candidates = [shutil.which("msedge"), shutil.which("chrome"),
                  r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                  r"C:\Program Files\Google\Chrome\Application\chrome.exe"]
    return next(c for c in candidates if c and Path(c).exists())


def main():
    REPORT.mkdir(exist_ok=True)
    page = REPORT / "reporte.html"
    page.write_text(build_html(), encoding="utf-8")
    pdf = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else REPORT / PDF_NAME
    before = pdf.stat().st_mtime if pdf.exists() else 0
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        subprocess.run([find_browser(), "--headless=new", "--disable-gpu", f"--user-data-dir={profile}",
                        "--no-pdf-header-footer", f"--print-to-pdf={pdf}", page.as_uri()],
                       check=True, capture_output=True, timeout=120)
        # En Windows el proceso lanzador puede terminar antes de que el PDF quede escrito.
        size = -1
        for _ in range(120):
            time.sleep(0.5)
            if pdf.exists() and pdf.stat().st_mtime > before:
                if pdf.stat().st_size == size:
                    break
                size = pdf.stat().st_size
        else:
            sys.exit("El navegador no generó el PDF")
    print(f"PDF: {pdf} ({pdf.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
