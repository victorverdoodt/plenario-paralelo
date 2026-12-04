import json, math, sys, concurrent.futures as cf, numpy as np
sys.path.insert(0,"/tmp/ovlib")
from ov_remoto import Remoto, B
import pyarrow.parquet as pq, pyarrow.compute as pc
caps=json.load(open("/tmp/ov/capitais.json")); hits=json.load(open("/tmp/ov/hits.json"))
R1,P1,R2,P2=0.3,0.01,0.06,0.0025
def um(item):
    key,tam,grupos=item
    f=pq.ParquetFile(Remoto(B+key,int(tam)))
    t=f.read_row_groups(grupos,columns=["bbox","height","num_floors"])
    bb=t.column("bbox").combine_chunks()
    xmin=bb.field("xmin").to_numpy(zero_copy_only=False);xmax=bb.field("xmax").to_numpy(zero_copy_only=False)
    ymin=bb.field("ymin").to_numpy(zero_copy_only=False);ymax=bb.field("ymax").to_numpy(zero_copy_only=False)
    h=t.column("height").to_numpy(zero_copy_only=False).astype(float)
    nf=t.column("num_floors").to_numpy(zero_copy_only=False).astype(float)
    res=[]
    for uf,_,la,lo in caps:
        cx=(xmin+xmax)/2; cy=(ymin+ymax)/2
        m=(np.abs(cx-lo)<R1)&(np.abs(cy-la)<R1)
        if not m.any(): continue
        kx=111320*math.cos(math.radians(la))
        area=(xmax[m]-xmin[m])*kx*(ymax[m]-ymin[m])*110540*0.8
        alt=np.where(np.isnan(h[m]), nf[m]*3.0, h[m])
        res.append((uf,cx[m]-lo,cy[m]-la,area,alt))
    return res
acc={}
with cf.ThreadPoolExecutor(16) as ex:
    for n,res in enumerate(ex.map(um,hits)):
        for uf,dx,dy,area,alt in res:
            acc.setdefault(uf,[]).append((dx,dy,area,alt))
        print(n,file=sys.stderr,end=" ",flush=True)
for uf,parts in acc.items():
    dx,dy,area,alt=(np.concatenate([p[i] for p in parts]) for i in range(4))
    np.savez_compressed(f"/tmp/ov/{uf}.npz",dx=dx,dy=dy,area=area,alt=alt)
    print(uf,len(dx),int(np.sum(~np.isnan(alt))))
