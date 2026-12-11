"""Orquestador de las pruebas: levanta la API compilada, ejecuta k6 y registra uso de recursos.

Uso (desde la raíz del backend):  python perf-tests/run.py load|stress|capacity|resilience|concurrency|ab
Requiere: contenedor `vocapath-perf-db` arriba, datos sembrados y `pnpm run build`.
"""

import argparse
import csv
import json
import os
import secrets
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

import psutil

PERF = Path(__file__).resolve().parent
ROOT = PERF.parent
RESULTS = PERF / "results"
CONTAINER = "vocapath-perf-db"
DB_URL = "postgresql://vocapath:vocapath@127.0.0.1:5433/vocapath"
BASE_URL = "http://127.0.0.1:3000"


def http_up() -> bool:
    try:
        urllib.request.urlopen(BASE_URL + "/", timeout=1)
        return True
    except urllib.error.HTTPError:
        return True  # cualquier respuesta HTTP (p. ej. 401) significa que está arriba
    except OSError:
        return False


def pool_variant(size: int) -> str:
    """Copia temporal del build con otro tamaño de pool (no toca src/ ni dist/).

    No se usa `?max=` en DATABASE_URL: postgres.js lo recibe como texto y crea 1 sola conexión.
    """
    target = PERF / ".tmp" / f"dist-pool{size}"
    shutil.copytree(ROOT / "dist", target, dirs_exist_ok=True)
    module = target / "database" / "database.module.js"
    code = (ROOT / "dist" / "database" / "database.module.js").read_text(encoding="utf-8")
    assert "postgres(connectionString)" in code
    patched = code.replace("postgres(connectionString)", f"postgres(connectionString, {{ max: {size} }})")
    module.write_text(patched, encoding="utf-8")
    return (target / "main.js").relative_to(ROOT).as_posix()


def start_api(out: Path, extra_env: dict, db_query: str = "", entry: str = "dist/main.js"):
    if http_up():
        sys.exit("Ya hay un servidor en el puerto 3000; detenlo antes de correr las pruebas.")
    env = {
        **os.environ,
        "NODE_ENV": "production",
        "PORT": "3000",
        "DATABASE_URL": DB_URL + db_query,
        "JWT_SECRET": secrets.token_hex(32),  # efímero, no se guarda
        "PERF_PROBE_FILE": str(out / "eventloop.csv"),
        **extra_env,
    }
    log = open(out / "server.log", "w", encoding="utf-8")
    api = subprocess.Popen(
        ["node", "--import", "./perf-tests/lib/eventloop-probe.mjs", entry],
        cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT,
    )
    for _ in range(100):
        if api.poll() is not None:
            sys.exit(f"La API terminó al arrancar; revisar {out / 'server.log'}")
        if http_up():
            return api, log
        time.sleep(0.2)
    api.kill()
    sys.exit("La API no respondió en 20 s")


def stop_api(api, log):
    for child in psutil.Process(api.pid).children(recursive=True):  # solo procesos creados por esta API
        child.terminate()
    api.terminate()
    api.wait(timeout=15)
    log.close()


def docker(*args) -> str:
    result = subprocess.run(["docker", *args], capture_output=True, text=True, timeout=30)
    return result.stdout.strip()


class Monitor:
    """Muestrea CPU/memoria (API y k6) cada segundo y el estado de PostgreSQL cada ~3 s."""

    def __init__(self, out: Path, api_pid: int, k6_pid: int):
        self.out, self.stop = out, threading.Event()
        self.threads = [
            threading.Thread(target=self._processes, args=(api_pid, k6_pid), daemon=True),
            threading.Thread(target=self._database, daemon=True),
        ]
        for thread in self.threads:
            thread.start()

    def _processes(self, api_pid, k6_pid):
        root, k6 = psutil.Process(api_pid), psutil.Process(k6_pid)
        api = [root, *root.children(recursive=True)]  # incluye los workers en la variante cluster
        for process in [*api, k6]:
            process.cpu_percent()
        psutil.cpu_percent()
        with open(self.out / "resources.csv", "w", newline="") as handle:
            writer = csv.writer(handle)
            writer.writerow(["ts", "api_cpu", "api_rss_mb", "k6_cpu", "system_cpu"])
            while not self.stop.wait(1):
                try:
                    writer.writerow([
                        round(time.time(), 1), sum(p.cpu_percent() for p in api),
                        round(sum(p.memory_info().rss for p in api) / 2**20, 1),
                        k6.cpu_percent(), psutil.cpu_percent(),
                    ])
                except psutil.NoSuchProcess:
                    break

    def _database(self):
        query = (
            "select count(*) filter (where state='active'), count(*) from pg_stat_activity "
            "where datname='vocapath' and pid<>pg_backend_pid() and backend_type='client backend'"
        )
        with open(self.out / "database.csv", "w", newline="") as handle:
            writer = csv.writer(handle)
            writer.writerow(["ts", "active", "connections", "db_cpu"])
            while not self.stop.wait(1):
                states = docker("exec", CONTAINER, "psql", "-U", "vocapath", "-d", "vocapath", "-AtF,", "-c", query)
                cpu = docker("stats", "--no-stream", "--format", "{{.CPUPerc}}", CONTAINER).rstrip("%")
                if "," in states:
                    writer.writerow([round(time.time(), 1), *states.split(","), cpu])
                    handle.flush()

    def close(self):
        self.stop.set()
        for thread in self.threads:
            thread.join(timeout=60)


def run_k6(name: str, script: str, env=None, api_env=None, db_query="", raw=True, during=None, entry="dist/main.js"):
    out = RESULTS / name
    out.mkdir(parents=True, exist_ok=True)
    api, log = start_api(out, api_env or {}, db_query, entry)
    try:
        command = ["k6", "run", "--quiet", "-e", f"OUT_DIR={out.as_posix()}", "-e", f"BASE_URL={BASE_URL}"]
        for key, value in (env or {}).items():
            command += ["-e", f"{key}={value}"]
        if raw:
            command += ["--out", f"csv={(out / 'raw.csv.gz').as_posix()}"]
        command.append(str(PERF / script))
        started = time.time()
        with open(out / "k6.log", "w", encoding="utf-8") as k6_log:
            k6 = subprocess.Popen(command, cwd=PERF, stdout=k6_log, stderr=subprocess.STDOUT)
            monitor = Monitor(out, api.pid, k6.pid)
            helper = threading.Thread(target=during, args=(out,), daemon=True) if during else None
            if helper:
                helper.start()
            code = k6.wait()
            monitor.close()
            if helper:
                helper.join()
        (out / "meta.json").write_text(json.dumps({
            "started": started, "finished": time.time(), "exit_code": code,
            "env": env or {}, "api_env": api_env or {}, "db_query": db_query, "entry": entry,
        }, indent=2))
        # k6 devuelve 99 cuando se incumple un umbral: es un resultado, no un error de ejecución.
        if code not in (0, 99):
            sys.exit(f"k6 terminó con código {code}; revisar {out / 'k6.log'}")
        print(f"[{name}] listo en {time.time() - started:.0f} s (código k6 {code})", flush=True)
    finally:
        stop_api(api, log)


def jwt_variant() -> str:
    """Copia temporal del build en la que JwtStrategy no consulta la base en cada petición."""
    target = PERF / ".tmp" / "dist-jwt"
    shutil.copytree(ROOT / "dist", target, dirs_exist_ok=True)
    strategy = target / "auth" / "strategies" / "jwt.strategy.js"
    code = (ROOT / "dist" / "auth" / "strategies" / "jwt.strategy.js").read_text(encoding="utf-8")
    original = "const user = await this.usersService.findById(payload.sub);"
    assert original in code
    strategy.write_text(code.replace(original, "const user = { id: payload.sub, email: payload.email };"), encoding="utf-8")
    return (target / "main.js").relative_to(ROOT).as_posix()


def cluster_variant(workers: int) -> str:
    """Lanzador temporal que ejecuta el mismo build en varios procesos con node:cluster."""
    target = PERF / ".tmp" / f"cluster{workers}.mjs"
    target.parent.mkdir(exist_ok=True)
    target.write_text(
        "import cluster from 'node:cluster';\n"
        f"if (cluster.isPrimary) for (let i = 0; i < {workers}; i++) cluster.fork();\n"
        "else await import('../../dist/main.js');\n", encoding="utf-8")
    return target.relative_to(ROOT).as_posix()


def ab():
    variants = {
        "base": {},
        "pool30": {"entry": pool_variant(30)},
        "jwt-sin-consulta": {"entry": jwt_variant()},
        "cluster4": {"entry": cluster_variant(4), "api_env": {"PERF_PROBE_FILE": ""}},
        # En Windows node:cluster no reparte por turnos salvo que se pida explícitamente.
        "cluster4-rr": {"entry": cluster_variant(4), "api_env": {"PERF_PROBE_FILE": "", "NODE_CLUSTER_SCHED_POLICY": "rr"}},
    }
    for name, options in variants.items():
        run_k6(f"ab/{name}", "ab-test.js", **options)
        time.sleep(15)


def outage(out: Path):
    """Simula la caída de la base de datos durante la prueba de resiliencia."""
    time.sleep(40)
    events = {"db_stop": time.time()}
    docker("stop", "-t", "1", CONTAINER)
    time.sleep(20)
    events["db_start"] = time.time()
    docker("start", CONTAINER)
    (out / "events.json").write_text(json.dumps(events))


def capacity():
    for endpoint in ["careers", "search", "detail", "compare", "simulator", "dates", "POST /auth/login"]:
        slug = "login" if endpoint.startswith("POST") else endpoint
        run_k6(f"capacity/{slug}", "capacity-test.js", env={"ENDPOINT": endpoint}, raw=False)
    # Validación A/B de dos propuestas sin tocar el código: tamaño del threadpool y del pool de conexiones.
    run_k6("capacity/login-threadpool12", "capacity-test.js", env={"ENDPOINT": "POST /auth/login"},
           api_env={"UV_THREADPOOL_SIZE": "12"}, raw=False)
    entry = pool_variant(30)
    for endpoint in ["detail", "simulator"]:
        run_k6(f"capacity/{endpoint}-pool30", "capacity-test.js", env={"ENDPOINT": endpoint}, raw=False, entry=entry)
    # Evidencia del error de configuración: ?max=30 en la URL termina en 1 conexión.
    run_k6("capacity/detail-maxurl", "capacity-test.js", env={"ENDPOINT": "detail"}, db_query="?max=30", raw=False)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("suite", choices=["load", "stress", "capacity", "resilience", "concurrency", "ab"])
    parser.add_argument("--steps", help="Escalones de VUs para estrés, p. ej. 100,200,400")
    args = parser.parse_args()

    if args.suite == "load":
        run_k6("load", "load-test.js")
    elif args.suite == "stress":
        run_k6("stress", "stress-test.js", env={"STEPS": args.steps} if args.steps else None)
    elif args.suite == "capacity":
        capacity()
    elif args.suite == "ab":
        ab()
    elif args.suite == "resilience":
        run_k6("resilience", "resilience-test.js", during=outage)
    else:
        run_k6("concurrency", "concurrency-test.js", raw=False)


if __name__ == "__main__":
    main()
