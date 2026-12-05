# Relevo real em volta de cada capital e cidade grande, para o zoom de cidade (o mapa de longe continua em hexágonos).
# Fonte: Terrain Tiles abertos da AWS (formato Terrarium; reúnem SRTM, ETOPO1 e outros DEMs públicos), zoom 10.
# Sai predios/t/<id>.bin: Int16 little-endian; os 2 primeiros valores são o meio-lado da área em 1e-4 grau e o
# número N de pontos por lado; depois N x N altitudes em metros, linha a linha do norte para o sul, oeste para leste.
# A área é um quadrado centrado no centro do lugar (o mesmo de predios/<UF>.json ou predios/m/<código>.json).
# Rodar: python relevo.py ../../../web/public/predios ../../../web/public/predios/t
import io, json, math, os, sys, glob, concurrent.futures as cf, threading
import numpy as np, requests
from PIL import Image

pasta, saida = sys.argv[1], sys.argv[2]
os.makedirs(saida, exist_ok=True)
Z, N, MARGEM = 10, 160, 0.33  # margem de pouco mais de um raio de hexágono (0,3 grau) além do raio da cidade
URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
S = requests.Session(); cache, trava = {}, threading.Lock()

def tile(x, y):
    with trava:
        if (x, y) in cache: return cache[(x, y)]
    for t in range(4):
        try:
            r = S.get(URL.format(z=Z, x=x, y=y), timeout=60); r.raise_for_status(); break
        except Exception:
            if t == 3: raise
    a = np.asarray(Image.open(io.BytesIO(r.content)).convert("RGB"), dtype=np.float64)
    e = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    with trava: cache[(x, y)] = e
    return e

def px(lat, lon):
    n = 2 ** Z
    x = (lon + 180) / 360 * n * 256
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n * 256
    return x, y

def lugar(arq):
    d = json.load(open(arq))
    la, lo = d["centro"]; R = d["niveis"]["cidade"]["raio"] + MARGEM
    lats = np.linspace(la + R, la - R, N); lons = np.linspace(lo - R, lo + R, N)
    out = np.zeros((N, N))
    for i, lat in enumerate(lats):
        for j, lon in enumerate(lons):
            x, y = px(lat, lon); tx, ty = int(x // 256), int(y // 256)
            e = tile(tx, ty); u, v = x - tx * 256, y - ty * 256
            u0, v0 = min(254, int(u)), min(254, int(v)); fu, fv = u - u0, v - v0
            out[i, j] = (e[v0, u0] * (1 - fu) * (1 - fv) + e[v0, u0 + 1] * fu * (1 - fv) + e[v0 + 1, u0] * (1 - fu) * fv + e[v0 + 1, u0 + 1] * fu * fv)
    id_ = os.path.basename(arq)[:-5]
    cab = np.array([round(R * 1e4), N], dtype="<i2")
    np.concatenate([cab, np.clip(np.round(out), -500, 3000).astype("<i2").reshape(-1)]).tofile(f"{saida}/{id_}.bin")
    return id_, float(out.min()), float(out.max())

if __name__ == "__main__":
    arqs = [a for a in glob.glob(f"{pasta}/*.json") + glob.glob(f"{pasta}/m/*.json") if not a.endswith("indice.json")]
    with cf.ThreadPoolExecutor(16) as ex:
        for id_, mn, mx in ex.map(lugar, arqs): print(id_, round(mn), round(mx), file=sys.stderr, flush=True)
    json.dump({"fonte": "AWS Terrain Tiles (Terrarium), zoom 10: SRTM, ETOPO1 e outros DEMs públicos (ver github.com/tilezen/joerd/blob/master/docs/attribution.md)",
               "formato": "Int16 LE: meio-lado em 1e-4 grau, N, depois N x N altitudes em metros, do norte para o sul e do oeste para o leste"},
              open(f"{saida}/LEIAME.json", "w"), ensure_ascii=False, indent=1)
