# Leitura remota (HTTP Range) dos parquets de prédios do Overture, sem baixar os arquivos inteiros.
import io, re, requests
B = "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/"
RELEASE = "release/2026-11-18.0/theme=buildings/type=building/"
S = requests.Session()

class Remoto(io.RawIOBase):
    def __init__(s, url, tam): s.url, s.tam, s.pos = url, tam, 0
    def seekable(s): return True
    def readable(s): return True
    def tell(s): return s.pos
    def seek(s, o, w=0):
        s.pos = o if w == 0 else s.pos + o if w == 1 else s.tam + o; return s.pos
    def read(s, n=-1):
        if n < 0: n = s.tam - s.pos
        if n == 0 or s.pos >= s.tam: return b""
        fim = min(s.tam, s.pos + n) - 1
        for t in range(5):
            try:
                r = S.get(s.url, headers={"Range": f"bytes={s.pos}-{fim}"}, timeout=180); r.raise_for_status(); break
            except Exception:
                if t == 4: raise
        s.pos += len(r.content); return r.content
    def readinto(s, b):
        d = s.read(len(b)); b[:len(d)] = d; return len(d)

def chaves():
    keys, tok = [], None
    while True:
        p = {"list-type": "2", "prefix": RELEASE}
        if tok: p["continuation-token"] = tok
        s = S.get(B, params=p, timeout=60).text
        keys += re.findall(r"<Key>(.*?)</Key>.*?<Size>(\d+)</Size>", s)
        m = re.search(r"<NextContinuationToken>(.*?)</NextContinuationToken>", s)
        if not m: return keys
        tok = m.group(1)
