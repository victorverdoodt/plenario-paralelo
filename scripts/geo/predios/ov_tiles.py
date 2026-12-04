import json, math, numpy as np, sys
caps=json.load(open("/tmp/ov/capitais.json"))
out=sys.argv[1]
NIVEIS=[("cidade",0.3,0.01),("bairro",0.06,0.0025)]
def grade(dx,dy,area,alt,raio,passo,la):
    m=(np.abs(dx)<raio)&(np.abs(dy)<raio)
    i=np.floor(dx[m]/passo).astype(int); j=np.floor(dy[m]/passo).astype(int)
    a=area[m]; h=alt[m]; k=~np.isnan(h)
    cel=(passo*111320*math.cos(math.radians(la)))*(passo*110540)
    chave=i*10000+j
    u,inv=np.unique(chave,return_inverse=True)
    A=np.bincount(inv,a,len(u)); N=np.bincount(inv,None,len(u))
    AK=np.bincount(inv[k],a[k],len(u)); AH=np.bincount(inv[k],a[k]*h[k],len(u)); NK=np.bincount(inv[k],None,len(u))
    hmax=np.zeros(len(u)); np.maximum.at(hmax,inv[k],h[k])
    cel_out=[]
    for n in range(len(u)):
        ii,jj=int(u[n]//10000) if u[n]>=0 else -int((-u[n]+9999)//10000), None
        ii=int(np.floor((u[n]+5000)/10000)); jj=int(u[n]-ii*10000)
        cob=min(1.0,A[n]/cel)
        if cob<0.01: continue
        # altura: média ponderada pela área onde ao menos 30% dos prédios têm altura registrada; senão 0 (= padrão)
        hm=AH[n]/AK[n] if NK[n]>=max(3,0.3*N[n]) else 0
        hx=hmax[n] if NK[n]>=max(3,0.3*N[n]) else 0
        cel_out.append([ii,jj,int(round(cob*1000)),int(round(hm)),int(round(hx)),int(N[n])])
    return cel_out
for uf,nome,la,lo in caps:
    d=np.load(f"/tmp/ov/{uf}.npz"); dx,dy,area,alt=d["dx"],d["dy"],d["area"],d["alt"]
    doc={"uf":uf,"capital":nome,"centro":[la,lo],
         "fonte":"Overture Maps Foundation, buildings 2026-11-18.0 (ODbL; inclui © colaboradores do OpenStreetMap, Microsoft e Google)",
         "colunas_celula":["i","j","cobertura_por_mil","altura_media_m","altura_max_m","predios"],
         "niveis":{}}
    for nome_n,raio,passo in NIVEIS:
        doc["niveis"][nome_n]={"raio":raio,"passo":passo,"celulas":grade(dx,dy,area,alt,raio,passo,la)}
    # nível mais próximo: os prédios um a um no centro (os maiores, até 12 mil)
    R3=0.015
    m=(np.abs(dx)<R3)&(np.abs(dy)<R3)
    idx=np.argsort(-area[m])[:12000]
    kx=111320*math.cos(math.radians(la))
    pr=[[int(round(dx[m][q]*1e5)),int(round(dy[m][q]*1e5)),int(round(math.sqrt(area[m][q]))),
         0 if np.isnan(alt[m][q]) else int(round(alt[m][q]))] for q in idx]
    doc["niveis"]["rua"]={"raio":R3,"colunas":["dx_1e5_grau","dy_1e5_grau","lado_m","altura_m"],"predios":pr}
    s=json.dumps(doc,separators=(",",":"),ensure_ascii=False)
    open(f"{out}/{uf}.json","w").write(s)
    print(uf,len(s)//1024,"KB",len(doc["niveis"]["cidade"]["celulas"]),len(doc["niveis"]["bairro"]["celulas"]),len(pr))
