#!/usr/bin/env python3
"""Registra en el Atlas territorial una orden ejecutiva confirmada en fuente oficial.

Uso:
  python3 repositorio/atlas_oe.py --listar
  python3 repositorio/atlas_oe.py --municipio "Guayama" --tipo integral --fecha 2026-10-05 \
      --oe OE-2026-052 --url https://docs.pr.gov/... --titulo "..."

--tipo: pot (primer plan), integral (revisión integral) o parcial (revisión parcial).
Solo modifica sitio/atlas/index.html. Repetir la misma orden no cambia nada.
"""
import argparse, datetime, json, re, sys
from pathlib import Path
from urllib.parse import urlparse

HTML = Path(__file__).resolve().parents[1] / "sitio" / "atlas" / "index.html"
MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()

def main():
    a = argparse.ArgumentParser()
    a.add_argument("--listar", action="store_true", help="órdenes ya registradas")
    for n in ("municipio", "tipo", "fecha", "oe", "url", "titulo"):
        a.add_argument("--" + n)
    x = a.parse_args()
    texto = HTML.read_text(encoding="utf-8")
    hallado = re.search(r"^const D=(.*);$", texto, re.M)
    if not hallado:
        sys.exit("No se encontró el bloque de datos del atlas.")
    d = json.loads(hallado.group(1))
    if x.listar:
        for m in d["m"]:
            for o in m["oe"]:
                print(o["n"], o["d"], m["name"])
        return
    if not all((x.municipio, x.tipo, x.fecha, x.oe, x.url, x.titulo)):
        a.error("faltan argumentos")
    m = next((m for m in d["m"] if m["name"] == x.municipio), None)
    if not m:
        sys.exit("Municipio no reconocido: " + x.municipio)
    if x.tipo not in ("pot", "integral", "parcial"):
        sys.exit("Tipo inválido.")
    fecha = datetime.date.fromisoformat(x.fecha)
    hoy = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=4)).date()
    if not datetime.date(1992, 1, 1) <= fecha <= hoy:
        sys.exit("Fecha fuera de rango.")
    if not re.fullmatch(r"OE-\d{4}-\d{3}", x.oe):
        sys.exit("Número de orden inválido (OE-AAAA-NNN).")
    u = urlparse(x.url)
    if u.scheme != "https" or u.hostname not in ("www.estado.pr.gov", "estado.pr.gov", "docs.pr.gov") or re.search(r'[\s"<>]', x.url):
        sys.exit("La fuente debe ser https de estado.pr.gov o docs.pr.gov.")
    if any(o["n"] == x.oe for o in m["oe"]):
        print("Sin cambios: la orden ya está registrada.")
        return
    f = x.fecha
    registradas = [m["pot"]] + [i["d"] for i in m["ints"]] + [p["d"] for p in m["partial"]]
    if f not in registradas:
        if x.tipo == "pot":
            if m["pot"]:
                sys.exit("El municipio ya tiene primer plan; revise si es una revisión.")
            m["pot"] = f
        elif not m["pot"]:
            sys.exit("El municipio no tiene primer plan registrado; revise el tipo.")
        elif x.tipo == "integral":
            m["ints"] = sorted(m["ints"] + [{"d": f, "src": [x.oe]}], key=lambda i: i["d"])
        else:
            m["partial"] = sorted(m["partial"] + [{"d": f, "c": "RPPOT"}], key=lambda p: p["d"])
        if x.tipo != "parcial":
            m["proc"] = None
    m["oe"].append({"n": x.oe, "d": f, "t": x.titulo.replace("<", "").replace(">", ""), "u": x.url})
    d["cut"] = hoy.isoformat()
    nuevo = json.dumps(d, ensure_ascii=False).replace("</", "<\\/")
    texto = texto[:hallado.start(1)] + nuevo + texto[hallado.end(1):]
    largo = f"{hoy.day} de {MESES[hoy.month - 1]} de {hoy.year}"
    texto = re.sub(r"Datos (?:al|actualizados al) \d+ de \w+ de \d{4}\.", f"Datos actualizados al {largo}.", texto)
    HTML.write_text(texto, encoding="utf-8")
    print(f"Registrada {x.oe} ({x.tipo}) en {x.municipio}.")

if __name__ == "__main__":
    main()
