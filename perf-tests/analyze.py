"""Procesa los resultados reales de k6 y de los monitores: genera gráficos PNG y results/metrics.json.

Uso (desde la raíz del backend):  python perf-tests/analyze.py
"""

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from matplotlib import font_manager  # noqa: E402

PERF = Path(__file__).resolve().parent
RESULTS = PERF / "results"
CHARTS = RESULTS / "charts"
BUCKET = 5  # segundos

BLUE, ORANGE, AQUA, YELLOW, VIOLET, RED = "#257de0", "#f47230", "#00b894", "#f2a600", "#6a4ce2", "#ec4647"
INK, MUTED, GRID = "#191919", "#666666", "#e6e6e6"

LOAD_PHASES = [("Ramp-up", 0, 60), ("Normal 200 VUs", 60, 240), ("Subida", 240, 300),
               ("Pico 500 VUs", 300, 480), ("Ramp-down", 480, 540)]
STRESS_STEPS = [500, 1000, 1500, 2000, 2500, 3000]

installed = {f.name for f in font_manager.fontManager.ttflist}
FONT = next((f for f in ("Poppins", "Century Gothic", "Segoe UI") if f in installed), "DejaVu Sans")
plt.rcParams.update({
    "font.family": FONT, "font.size": 8, "text.color": INK, "axes.labelcolor": MUTED,
    "xtick.color": MUTED, "ytick.color": MUTED, "axes.edgecolor": GRID, "axes.spines.top": False,
    "axes.spines.right": False, "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6,
    "axes.titlesize": 8.5, "axes.titleweight": "bold", "axes.titlelocation": "left",
    "legend.frameon": False, "legend.fontsize": 7.5, "savefig.dpi": 220, "figure.constrained_layout.use": True,
})


def read_raw(suite: str):
    """Devuelve (peticiones, vus, t0). Excluye las peticiones de setup()."""
    columns = ["metric_name", "timestamp", "metric_value", "name", "status", "group"]
    frame = pd.read_csv(RESULTS / suite / "raw.csv.gz", usecols=lambda c: c in columns, low_memory=False)
    traffic = frame[(frame.get("group", "") != "::setup") & (frame["name"] != "setup")]
    duration = traffic[traffic.metric_name == "http_req_duration"].reset_index(drop=True)
    failed = traffic[traffic.metric_name == "http_req_failed"].reset_index(drop=True)
    assert len(duration) == len(failed), "las series de duración y fallos no coinciden"
    requests = pd.DataFrame({
        "ts": duration.timestamp, "ms": duration.metric_value, "endpoint": duration["name"],
        "status": duration.status.fillna(0).astype(int), "failed": failed.metric_value,
    })
    t0 = requests.ts.min()
    requests["t"] = requests.ts - t0
    requests["kind"] = np.where(requests.endpoint == "POST /auth/login", "login",
                                np.where(requests.endpoint.str.startswith("GET"), "read", "write"))
    vus = frame[frame.metric_name == "vus"][["timestamp", "metric_value"]]
    vus = pd.DataFrame({"t": vus.timestamp - t0, "vus": vus.metric_value})
    return requests, vus[vus.t >= 0], t0


def stats(group: pd.DataFrame, seconds: float) -> dict:
    ms = group.ms
    return {
        "n": int(len(ms)), "min": ms.min(), "avg": ms.mean(), "med": ms.median(),
        "p90": ms.quantile(0.90), "p95": ms.quantile(0.95), "p99": ms.quantile(0.99), "max": ms.max(),
        "rps": len(ms) / seconds, "errors_pct": 100 * group.failed.mean(),
    }


def series(requests: pd.DataFrame) -> pd.DataFrame:
    bucket = (requests.t // BUCKET) * BUCKET
    grouped = requests.groupby(bucket)
    out = pd.DataFrame({"rps": grouped.size() / BUCKET, "errors_pct": 100 * grouped.failed.mean()})
    reads = requests[requests.kind == "read"]
    logins = requests[requests.kind == "login"]
    for q, label in [(0.5, "p50"), (0.9, "p90"), (0.95, "p95")]:
        out[label] = reads.groupby((reads.t // BUCKET) * BUCKET).ms.quantile(q)
    out["login_p90"] = logins.groupby((logins.t // BUCKET) * BUCKET).ms.quantile(0.9)
    return out


def timeline(suite: str, name: str, t0: float) -> pd.DataFrame:
    frame = pd.read_csv(RESULTS / suite / f"{name}.csv")
    frame["t"] = frame.ts - t0
    meta = json.loads((RESULTS / suite / "meta.json").read_text())
    return frame[(frame.t >= 0) & (frame.ts <= meta["finished"])]


def panels(rows: int, height: float):
    fig, axes = plt.subplots(rows, 1, sharex=True, figsize=(6.5, height))
    return fig, np.atleast_1d(axes)


def clock(axis):
    axis.xaxis.set_major_formatter(lambda s, _: f"{int(s // 60)}:{int(s % 60):02d}")
    axis.xaxis.set_major_locator(plt.MultipleLocator(60))
    axis.set_xlabel("tiempo desde el inicio de la prueba (min:s)")


def save(fig, name: str):
    fig.savefig(CHARTS / f"{name}.png")
    plt.close(fig)


def vus_panel(axis, vus):
    axis.fill_between(vus.t, vus.vus, color=BLUE, alpha=0.12, linewidth=0)
    axis.plot(vus.t, vus.vus, color=BLUE, linewidth=1.6)
    axis.set_title("Usuarios virtuales (VUs)")
    axis.set_ylim(0)


def latency_panel(axis, data, log=False):
    for column, color, label in [("p50", BLUE, "p50"), ("p90", ORANGE, "p90"), ("p95", AQUA, "p95")]:
        axis.plot(data.index, data[column], color=color, linewidth=1.5, label=label)
    axis.axhline(300, color=RED, linewidth=1, linestyle="--", label="RNF01: 300 ms")
    axis.set_title("Latencia de las lecturas (ms)" + (", escala logarítmica" if log else ""))
    if log:
        axis.set_yscale("log")
        axis.yaxis.set_major_formatter(lambda v, _: f"{v:,.0f}".replace(",", "."))
    else:
        axis.set_ylim(0, max(390, data.p95.max() * 1.3))  # deja la leyenda sobre la línea de 300 ms
    axis.legend(ncols=4, loc="upper left")


def line_panel(axis, x, y, title, color, ymax=None):
    axis.plot(x, y, color=color, linewidth=1.5)
    axis.set_title(title)
    axis.set_ylim(0, ymax)


def time_charts(prefix: str, requests, vus, t0, log: bool):
    data = series(requests)

    fig, ax = panels(3, 5.8)
    vus_panel(ax[0], vus)
    latency_panel(ax[1], data, log)
    line_panel(ax[2], data.index, data.login_p90, "Latencia p90 de POST /auth/login (ms)", VIOLET)
    if log:
        ax[2].set_yscale("log")
        ax[2].set_ylim(10, None)
        ax[2].yaxis.set_major_formatter(lambda v, _: f"{v:,.0f}".replace(",", "."))
    clock(ax[-1])
    save(fig, f"{prefix}_latencia")

    fig, ax = panels(3, 5.2)
    vus_panel(ax[0], vus)
    line_panel(ax[1], data.index, data.rps, "Rendimiento (peticiones por segundo)", BLUE)
    line_panel(ax[2], data.index, data.errors_pct, "Peticiones HTTP fallidas (%)", RED,
               max(1.0, data.errors_pct.max() * 1.15))
    clock(ax[-1])
    save(fig, f"{prefix}_throughput")

    resources, loop = timeline(prefix_dir[prefix], "resources", t0), timeline(prefix_dir[prefix], "eventloop", t0)
    database = timeline(prefix_dir[prefix], "database", t0)
    fig, ax = panels(4, 6.8)
    line_panel(ax[0], loop.t, 100 * loop.elu, "Utilización del event loop de la API (%)", ORANGE, 105)
    line_panel(ax[1], resources.t, resources.api_cpu, "CPU del proceso API (100 % = un núcleo)", BLUE)
    ax[2].plot(resources.t, resources.system_cpu, color=BLUE, linewidth=1.4, label="equipo completo")
    ax[2].plot(resources.t, resources.k6_cpu / 12, color=AQUA, linewidth=1.4, label="solo k6")
    ax[2].set_title("CPU total del equipo (% de 12 hilos)")
    ax[2].set_ylim(0, 105)
    ax[2].legend(ncols=2, loc="upper left")
    ax[3].plot(database.t, database.connections, color=BLUE, linewidth=1.4, label="abiertas")
    ax[3].plot(database.t, database.active, color=ORANGE, linewidth=1.4, label="activas")
    ax[3].set_title("Conexiones de la API a PostgreSQL (pool por defecto: 10)")
    ax[3].set_ylim(0, 13)
    ax[3].legend(ncols=2, loc="upper left")
    clock(ax[-1])
    save(fig, f"{prefix}_recursos")


prefix_dir = {"carga": "load", "estres": "stress"}


def window_resources(suite, t0, start, end) -> dict:
    out = {}
    resources, loop = timeline(suite, "resources", t0), timeline(suite, "eventloop", t0)
    database = timeline(suite, "database", t0)
    r = resources[(resources.t >= start) & (resources.t < end)]
    e = loop[(loop.t >= start) & (loop.t < end)]
    d = database[(database.t >= start) & (database.t < end)]
    out["api_cpu"], out["system_cpu"], out["rss_mb"] = r.api_cpu.mean(), r.system_cpu.mean(), r.api_rss_mb.max()
    out["elu"], out["eld_p99"] = e.elu.mean(), e.eld_p99_ms.median()
    out["db_conn"], out["db_active"] = d.connections.max(), d.active.mean()
    return out


def endpoint_table(requests, seconds):
    return {name: stats(group, seconds) for name, group in requests.groupby("endpoint")}


def endpoint_chart(table: dict, name: str, title: str):
    order = sorted(table, key=lambda k: table[k]["p90"])
    y = np.arange(len(order))
    fig, ax = plt.subplots(figsize=(6.5, 3.8))
    ax.barh(y + 0.19, [table[k]["p95"] for k in order], height=0.36, color=AQUA, label="p95")
    ax.barh(y - 0.19, [table[k]["p90"] for k in order], height=0.36, color=ORANGE, label="p90")
    for i, key in enumerate(order):
        ax.annotate(f"{table[key]['p90']:.0f}", (table[key]["p90"], i - 0.19), xytext=(3, 0),
                    textcoords="offset points", va="center", fontsize=6.5, color=MUTED)
    ax.set_yticks(y, order)
    ax.grid(axis="y", visible=False)
    ax.set_title(title)
    ax.set_xlabel("ms (la etiqueta numérica es el p90)")
    limit = max(table[k]["p95"] for k in order)
    if limit > 150:
        ax.axvline(300, color=RED, linestyle="--", linewidth=1, label="RNF01: 300 ms (solo lecturas)")
    ax.legend(loc="lower right")
    save(fig, name)


def load_suite() -> dict:
    requests, vus, t0 = read_raw("load")
    time_charts("carga", requests, vus, t0, log=False)
    total = requests.t.max()
    result = {"duration_s": float(total), "overall": stats(requests, total),
              "kinds": {k: stats(g, total) for k, g in requests.groupby("kind")},
              "endpoints": endpoint_table(requests, total), "phases": {}}
    for label, start, end in LOAD_PHASES:
        part = requests[(requests.t >= start) & (requests.t < end)]
        result["phases"][label] = {
            "all": stats(part, end - start), "read": stats(part[part.kind == "read"], end - start),
            "login": stats(part[part.kind == "login"], end - start), "res": window_resources("load", t0, start, end),
        }
    endpoint_chart(result["endpoints"], "carga_endpoints", "Latencia por endpoint durante la prueba de carga")
    return result


def stress_suite() -> dict:
    requests, vus, t0 = read_raw("stress")
    time_charts("estres", requests, vus, t0, log=True)
    total = requests.t.max()
    result = {"duration_s": float(total), "overall": stats(requests, total),
              "kinds": {k: stats(g, total) for k, g in requests.groupby("kind")},
              "endpoints": endpoint_table(requests, total), "steps": [], "statuses": {}}
    windows = [(str(vu), vu, i * 90 + 30, i * 90 + 90) for i, vu in enumerate(STRESS_STEPS)]
    recovery_start = len(STRESS_STEPS) * 90 + 20
    windows.append(("Recuperación (últimos 60 s)", 200, recovery_start + 60, recovery_start + 120))
    for label, vu, start, end in windows:
        part = requests[(requests.t >= start) & (requests.t < end)]
        result["steps"].append({
            "label": label, "vus": vu, "all": stats(part, end - start),
            "read": stats(part[part.kind == "read"], end - start),
            "login": stats(part[part.kind == "login"], end - start), "res": window_resources("stress", t0, start, end),
        })
    result["statuses"] = {str(k): int(v) for k, v in requests.status.value_counts().items()}

    # Segundos que tarda el p90 de lectura en volver a <= 300 ms desde que empieza a bajar la carga.
    data = series(requests)
    after = data[data.index >= len(STRESS_STEPS) * 90]
    bad = after[after.p90 > 300]
    result["recovery_s"] = float(bad.index.max() + BUCKET - len(STRESS_STEPS) * 90) if len(bad) else 0.0

    steps = result["steps"][:-1]
    x = [s["vus"] for s in steps]
    fig, ax = panels(3, 5.4)
    line_panel(ax[0], x, [s["all"]["rps"] for s in steps], "Rendimiento sostenido (peticiones/s)", BLUE)
    for key, color, label in [("read", ORANGE, "lecturas"), ("login", VIOLET, "login")]:
        ax[1].plot(x, [s[key]["p90"] for s in steps], color=color, marker="o", markersize=4, label=label)
    ax[1].axhline(300, color=RED, linestyle="--", linewidth=1, label="RNF01: 300 ms")
    ax[1].set_yscale("log")
    ax[1].yaxis.set_major_formatter(lambda v, _: f"{v:,.0f}".replace(",", "."))
    ax[1].set_title("Latencia p90 (ms), escala logarítmica")
    ax[1].legend(ncols=3, loc="upper left")
    line_panel(ax[2], x, [100 * s["res"]["elu"] for s in steps], "Utilización del event loop (%)", ORANGE, 105)
    for axis in ax:
        for line in axis.get_lines()[:1]:
            line.set_marker("o")
            line.set_markersize(4)
    ax[2].set_xticks(x)
    ax[2].set_xlabel("usuarios virtuales del escalón")
    save(fig, "estres_escalones")
    endpoint_chart(result["endpoints"], "estres_endpoints", "Latencia por endpoint durante la prueba de estrés")
    return result


def capacity_suite() -> dict:
    out = {}
    for folder in sorted((RESULTS / "capacity").iterdir()):
        metrics = json.loads((folder / "summary.json").read_text(encoding="utf-8"))["metrics"]
        meta = json.loads((folder / "meta.json").read_text())
        values = metrics["http_req_duration{type:cap}"]["values"]
        count = metrics["http_reqs{type:cap}"]["values"]["count"]
        # Se descartan los primeros segundos (arranque e inicio de sesión de los VUs).
        start, end = meta["finished"] - 18, meta["finished"] - 1
        row = {"n": count, "rps": count / 20, "avg": values["avg"], "p90": values["p(90)"], "p95": values["p(95)"],
               "errors_pct": 100 * metrics["http_req_failed{type:cap}"]["values"]["rate"]}
        for name, columns in [("resources", ["api_cpu", "system_cpu"]), ("eventloop", ["elu"]),
                              ("database", ["connections", "active", "db_cpu"])]:
            frame = pd.read_csv(folder / f"{name}.csv")
            window = frame[(frame.ts >= start) & (frame.ts <= end)]
            for column in columns:
                row[column] = window[column].median()
        out[folder.name] = row

    labels = {"careers": "GET /careers (200 filas)", "search": "GET /careers?search=",
              "detail": "GET /careers/:id", "compare": "GET /careers/compare",
              "simulator": "GET /simulator/:careerId", "dates": "GET /paes-dates", "login": "POST /auth/login"}
    order = sorted(labels, key=lambda k: out[k]["rps"])
    fig, ax = plt.subplots(figsize=(6.5, 3.1))
    ax.barh([labels[k] for k in order], [out[k]["rps"] for k in order], height=0.6, color=BLUE)
    for i, key in enumerate(order):
        ax.annotate(f"{out[key]['rps']:.0f}", (out[key]["rps"], i), xytext=(3, 0), textcoords="offset points",
                    va="center", fontsize=7, color=MUTED)
    ax.grid(axis="y", visible=False)
    ax.set_title("Capacidad máxima por endpoint aislado (50 VUs sin pausas)")
    ax.set_xlabel("peticiones por segundo")
    save(fig, "capacidad_endpoints")
    return out


def resilience_suite() -> dict:
    requests, _, t0 = read_raw("resilience")
    events = json.loads((RESULTS / "resilience" / "events.json").read_text())
    down, up = events["db_stop"] - t0, events["db_start"] - t0
    requests["class"] = np.select(
        [requests.status == 0, requests.status >= 500, requests.status >= 400],
        ["sin respuesta", "5xx", "4xx"], "2xx")
    bucket = (requests.t // 2) * 2
    counts = requests.groupby([bucket, "class"]).size().unstack(fill_value=0)
    counts = counts.reindex(np.arange(0, requests.t.max() + 2, 2), fill_value=0)
    p95 = requests.groupby(bucket).ms.quantile(0.95).reindex(counts.index)

    fig, ax = panels(2, 4.4)
    bottom = np.zeros(len(counts))
    for label, color in [("2xx", BLUE), ("4xx", ORANGE), ("5xx", RED), ("sin respuesta", VIOLET)]:
        if label in counts:
            ax[0].bar(counts.index, counts[label] / 2, width=1.7, bottom=bottom, color=color, label=label, align="edge")
            bottom += counts[label].to_numpy() / 2
    ax[0].set_title("Respuestas por segundo según código HTTP")
    ax[0].set_ylim(0, bottom.max() * 1.35)
    ax[0].legend(ncols=4, loc="upper left")
    ax[1].plot(p95.index, p95, color=AQUA, linewidth=1.5, marker=".", markersize=3)
    ax[1].set_yscale("log")
    ax[1].yaxis.set_major_formatter(lambda v, _: f"{v:,.0f}".replace(",", "."))
    ax[1].set_title("Latencia p95 (ms), escala logarítmica")
    for axis in ax:
        axis.axvspan(down, up, color=RED, alpha=0.08, linewidth=0)
    ax[1].annotate("PostgreSQL detenido", ((down + up) / 2, 0.45), xycoords=("data", "axes fraction"),
                   ha="center", fontsize=7, color=MUTED)
    clock(ax[-1])
    ax[-1].xaxis.set_major_locator(plt.MultipleLocator(10))
    save(fig, "resiliencia")

    errors = requests[requests.failed > 0]
    recovered = requests[(requests.t > up) & (requests.failed > 0)]
    return {
        "total": int(len(requests)), "failed": int(len(errors)), "down_s": down, "up_s": up,
        "statuses": {str(k): int(v) for k, v in requests.status.value_counts().items()},
        "failed_by_endpoint": {k: int(v) for k, v in errors.endpoint.value_counts().items()},
        "max_ms": requests.ms.max(),
        "last_error_after_restart_s": float(recovered.t.max() - up) if len(recovered) else 0.0,
    }


def ab_suite() -> dict:
    out = {}
    for name in ["base", "pool30", "jwt-sin-consulta", "cluster4", "cluster4-rr"]:
        requests, _, t0 = read_raw(f"ab/{name}")
        start, end = 45, 90  # segundos ya en la meseta de 2000 VUs
        part = requests[(requests.t >= start) & (requests.t < end)]
        resources = timeline(f"ab/{name}", "resources", t0)
        window = resources[(resources.t >= start) & (resources.t < end)]
        out[name] = {"all": stats(part, end - start), "read": stats(part[part.kind == "read"], end - start),
                     "login": stats(part[part.kind == "login"], end - start),
                     "api_cpu": window.api_cpu.mean(), "system_cpu": window.system_cpu.mean()}

    labels = {"base": "Base (actual)", "pool30": "Pool de 30 conexiones",
              "jwt-sin-consulta": "JWT sin consulta a BD", "cluster4": "Cluster 4 (reparto del SO)",
              "cluster4-rr": "Cluster 4 (round-robin)"}
    order = list(labels)[::-1]
    fig, ax = plt.subplots(1, 2, sharey=True, figsize=(6.5, 2.6))
    for axis, title, value, color in [(ax[0], "Peticiones por segundo", lambda k: out[k]["all"]["rps"], BLUE),
                                      (ax[1], "p90 de lecturas (ms)", lambda k: out[k]["read"]["p90"], ORANGE)]:
        axis.barh([labels[k] for k in order], [value(k) for k in order], height=0.6, color=color)
        for i, key in enumerate(order):
            axis.annotate(f"{value(key):.0f}", (value(key), i), xytext=(3, 0), textcoords="offset points",
                          va="center", fontsize=7, color=MUTED)
        axis.set_title(title)
        axis.grid(axis="y", visible=False)
        axis.set_xlim(0, max(value(k) for k in order) * 1.18)
    ax[1].axvline(300, color=RED, linestyle="--", linewidth=1)
    save(fig, "ab_variantes")
    return out


def concurrency_suite() -> dict:
    metrics = json.loads((RESULTS / "concurrency" / "summary.json").read_text(encoding="utf-8"))["metrics"]
    count = lambda name: metrics.get(name, {}).get("values", {}).get("count", 0)  # noqa: E731
    log = (RESULTS / "concurrency" / "server.log").read_text(encoding="utf-8", errors="replace")
    return {"creados": count("intentos_creados"), "error_500": count("intentos_error_500"),
            "rechazados": count("intentos_rechazados"),
            "unicidad": log.count('violates unique constraint "paes_attempts_user_subject_mencion_unique"'),
            "llave_foranea": log.count('violates foreign key constraint "user_scores_attempt_id')}


def main():
    CHARTS.mkdir(parents=True, exist_ok=True)
    result = {"load": load_suite(), "stress": stress_suite(), "capacity": capacity_suite(),
              "resilience": resilience_suite(), "concurrency": concurrency_suite(), "ab": ab_suite(), "font": FONT}
    (RESULTS / "metrics.json").write_text(
        json.dumps(result, indent=1, ensure_ascii=False, default=float), encoding="utf-8")
    print("Gráficos:", ", ".join(sorted(p.name for p in CHARTS.glob("*.png"))))


if __name__ == "__main__":
    main()
