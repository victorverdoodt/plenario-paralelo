# Prédios reais das cidades com 100 mil habitantes ou mais (fora as capitais), do mesmo Overture usado nas capitais.
# Rodar: python ov_cidades.py cidades100k.json ../../../web/public/predios/m
#   cidades100k.json: [[uf, nome, lat, lon, populacao, codigo_ibge], ...]: municípios do Censo 2022 (IBGE; tabela em
#   github.com/turicas/censo-ibge) com 100 mil+ habitantes, fora as capitais, e coordenadas de kelvins/municipios-brasileiros.
# Lê só o rodapé de cada parquet para achar os row groups que tocam as cidades; depois só as colunas bbox/height/num_floors.
import json, math, sys, os, concurrent.futures as cf, numpy as np
import pyarrow.parquet as pq
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ov_scan_lib import Remoto, B, chaves

cidades = json.load(open(sys.argv[1])); saida = sys.argv[2]; os.makedirs(saida, exist_ok=True)
def raio_cidade(pop): return round(min(0.15, 0.05 * (pop / 1e5) ** 0.4), 3)
NIV = {"bairro": (0.03, 0.002), "rua": 0.01}
R = [raio_cidade(c[4]) for c in cidades]

def varre(k):
    key, tam = k
    md = pq.ParquetFile(Remoto(B + key, int(tam))).metadata
    nomes = [md.schema.column(i).path for i in range(md.num_columns)]
    ix, iy = nomes.index("bbox.xmin"), nomes.index("bbox.ymin")
    hits = []
    for g in range(md.num_row_groups):
        sx = md.row_group(g).column(ix).statistics; sy = md.row_group(g).column(iy).statistics
        if not sx or not sx.has_min_max: continue
        if any(sx.min <= c[3] + r and sx.max >= c[3] - r and sy.min <= c[2] + r and sy.max >= c[2] - r for c, r in zip(cidades, R)):
            hits.append(g)
    return key, tam, hits

def extrai(item):
    key, tam, grupos = item
    t = pq.ParquetFile(Remoto(B + key, int(tam))).read_row_groups(grupos, columns=["bbox", "height", "num_floors"])
    bb = t.column("bbox").combine_chunks()
    f = lambda n: bb.field(n).to_numpy(zero_copy_only=False)
    xmin, xmax, ymin, ymax = f("xmin"), f("xmax"), f("ymin"), f("ymax")
    h = t.column("height").to_numpy(zero_copy_only=False).astype(float)
    nf = t.column("num_floors").to_numpy(zero_copy_only=False).astype(float)
    cx, cy = (xmin + xmax) / 2, (ymin + ymax) / 2
    res = []
    for n, (c, r) in enumerate(zip(cidades, R)):
        m = (np.abs(cx - c[3]) < r) & (np.abs(cy - c[2]) < r)
        if not m.any(): continue
        kx = 111320 * math.cos(math.radians(c[2]))
        area = (xmax[m] - xmin[m]) * kx * (ymax[m] - ymin[m]) * 110540 * 0.8
        res.append((n, cx[m] - c[3], cy[m] - c[2], area, np.where(np.isnan(h[m]), nf[m] * 3.0, h[m])))
    return res

def grade(dx, dy, area, alt, raio, passo, la):
    m = (np.abs(dx) < raio) & (np.abs(dy) < raio)
    i = np.floor(dx[m] / passo).astype(int); j = np.floor(dy[m] / passo).astype(int)
    a, h = area[m], alt[m]; k = ~np.isnan(h)
    cel = (passo * 111320 * math.cos(math.radians(la))) * (passo * 110540)
    u, inv = np.unique(i * 10000 + j, return_inverse=True)
    A = np.bincount(inv, a, len(u)); N = np.bincount(inv, None, len(u))
    AK = np.bincount(inv[k], a[k], len(u)); AH = np.bincount(inv[k], a[k] * h[k], len(u)); NK = np.bincount(inv[k], None, len(u))
    hmax = np.zeros(len(u)); np.maximum.at(hmax, inv[k], h[k])
    out = []
    for n in range(len(u)):
        ii = int(np.floor((u[n] + 5000) / 10000)); jj = int(u[n] - ii * 10000)
        cob = min(1.0, A[n] / cel)
        if cob < 0.01: continue
        ok = NK[n] >= max(3, 0.3 * N[n])
        out.append([ii, jj, int(round(cob * 1000)), int(round(AH[n] / AK[n])) if ok else 0, int(round(hmax[n])) if ok else 0, int(N[n])])
    return out

if __name__ == "__main__":
    with cf.ThreadPoolExecutor(24) as ex: hits = [x for x in ex.map(varre, chaves()) if x[2]]
    print("row groups:", sum(len(h) for _, _, h in hits), file=sys.stderr, flush=True)
    acc = {}
    with cf.ThreadPoolExecutor(16) as ex:
        for q, res in enumerate(ex.map(extrai, hits)):
            for n, *arr in res: acc.setdefault(n, []).append(arr)
            print(q, file=sys.stderr, end=" ", flush=True)
    indice = []
    for n, partes in sorted(acc.items()):
        uf, nome, la, lo, pop, cod = cidades[n]
        dx, dy, area, alt = (np.concatenate([p[i] for p in partes]) for i in range(4))
        rc = R[n]; passo_c = 0.005 if rc >= 0.08 else 0.004
        doc = {"uf": uf, "cidade": nome, "codigo_ibge": cod, "populacao_2022": pop, "centro": [la, lo],
               "fonte": "Overture Maps Foundation, buildings 2026-11-18.0 (ODbL; inclui © colaboradores do OpenStreetMap, Microsoft e Google)",
               "colunas_celula": ["i", "j", "cobertura_por_mil", "altura_media_m", "altura_max_m", "predios"],
               "niveis": {"cidade": {"raio": rc, "passo": passo_c, "celulas": grade(dx, dy, area, alt, rc, passo_c, la)},
                          "bairro": {"raio": NIV["bairro"][0], "passo": NIV["bairro"][1], "celulas": grade(dx, dy, area, alt, *NIV["bairro"], la)}}}
        R3 = NIV["rua"]; m = (np.abs(dx) < R3) & (np.abs(dy) < R3); idx = np.argsort(-area[m])[:5000]
        doc["niveis"]["rua"] = {"raio": R3, "colunas": ["dx_1e5_grau", "dy_1e5_grau", "lado_m", "altura_m"],
            "predios": [[int(round(dx[m][q] * 1e5)), int(round(dy[m][q] * 1e5)), int(round(math.sqrt(area[m][q]))),
                         0 if np.isnan(alt[m][q]) else int(round(alt[m][q]))] for q in idx]}
        open(f"{saida}/{cod}.json", "w").write(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
        indice.append([cod, uf, nome, la, lo, pop])
        print(nome, len(dx), file=sys.stderr)
    json.dump({"fonte_populacao": "IBGE, Censo 2022", "colunas": ["codigo_ibge", "uf", "nome", "lat", "lon", "populacao"], "cidades": indice},
              open(f"{saida}/indice.json", "w"), ensure_ascii=False, separators=(",", ":"))
