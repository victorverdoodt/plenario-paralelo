# Lê só o rodapé de cada parquet de prédios do Overture e acha os row groups que tocam as capitais.
import json, struct, io, requests, concurrent.futures as cf
import pyarrow.parquet as pq
B="https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/"
S=requests.Session()
class Remoto(io.RawIOBase):
    def __init__(s,url,tam): s.url,s.tam,s.pos=url,tam,0
    def seekable(s): return True
    def readable(s): return True
    def tell(s): return s.pos
    def seek(s,o,w=0):
        s.pos = o if w==0 else s.pos+o if w==1 else s.tam+o; return s.pos
    def read(s,n=-1):
        if n<0: n=s.tam-s.pos
        if n==0 or s.pos>=s.tam: return b""
        fim=min(s.tam,s.pos+n)-1
        for t in range(4):
            try:
                r=S.get(s.url,headers={"Range":f"bytes={s.pos}-{fim}"},timeout=120); r.raise_for_status(); break
            except Exception:
                if t==3: raise
        s.pos+=len(r.content); return r.content
    def readinto(s,b):
        d=s.read(len(b)); b[:len(d)]=d; return len(d)
