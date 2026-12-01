"""Extrae, sin clave de API, las tablas detalladas de la ACS 2020-2024 (5 años) que
requiere el IDSEM 2026 para Puerto Rico y sus 78 municipios.
Fuente: U.S. Census Bureau, ACS Summary File basado en tablas (www2.census.gov).
Salida: repositorio/idsem/acs5_2024/<tabla>.csv (todas las líneas, estimado y MOE90)
y manifiesto.json con URL, fecha y SHA256 de cada archivo original."""
import csv, hashlib, io, json, os, sys, time, urllib.request
from datetime import datetime, timezone

YEAR = 2024
BASE = f"https://www2.census.gov/programs-surveys/acs/summary_file/{YEAR}/table-based-SF/data/5YRData/"
TABLAS = ["B10050", "B14002", "B14003", "B15003", "B17010", "B19013", "B19083", "B22001",
          "B22002", "B23001", "B25003", "B25044", "B27001", "B27002", "B01001"]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), f"acs5_{YEAR}")
os.makedirs(OUT, exist_ok=True)

def bajar(url, intentos=4):
    for i in range(intentos):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "territorio78-idsem"}), timeout=300) as r:
                return r.read()
        except Exception as e:
            if i == intentos - 1:
                raise
            time.sleep(10 * (i + 1))

manifiesto = {"fuente": BASE, "consultado_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"), "tablas": {}}
for t in TABLAS:
    url = f"{BASE}acsdt5y{YEAR}-{t.lower()}.dat"
    body = bajar(url)
    rd = csv.reader(io.TextIOWrapper(io.BytesIO(body), encoding="utf-8-sig"), delimiter="|")
    campos = next(rd)
    gi = campos.index("GEO_ID")
    filas = [r for r in rd if r and (r[gi] == "0400000US72" or (r[gi].startswith("0500000US72") and len(r[gi]) == 14))]
    muni = sum(1 for r in filas if r[gi].startswith("0500000US72"))
    if muni != 78 or not any(r[gi] == "0400000US72" for r in filas):
        sys.exit(f"{t}: cobertura inesperada ({muni} municipios)")
    with open(os.path.join(OUT, f"{t}.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(campos); w.writerows(filas)
    manifiesto["tablas"][t] = {"url": url, "sha256": hashlib.sha256(body).hexdigest(), "columnas": len(campos), "filas": len(filas)}
    print(t, len(campos), "columnas,", len(filas), "filas")
# Etiquetas oficiales de cada celda (metadatos de la API; no requieren clave)
os.makedirs(os.path.join(OUT, "etiquetas"), exist_ok=True)
for t in TABLAS:
    url = f"https://api.census.gov/data/{YEAR}/acs/acs5/groups/{t}.json"
    g = json.loads(bajar(url))["variables"]
    et = {k: {"label": v["label"], "concept": v.get("concept")} for k, v in sorted(g.items()) if k.endswith("E")}
    json.dump({"url": url, "variables": et}, open(os.path.join(OUT, "etiquetas", f"{t}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    manifiesto["tablas"][t]["etiquetas"] = url
json.dump(manifiesto, open(os.path.join(OUT, "manifiesto.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
