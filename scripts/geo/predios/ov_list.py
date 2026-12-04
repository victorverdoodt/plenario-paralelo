import re, urllib.parse, requests, json
B="https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/"
keys=[];tok=None
while True:
    p={"list-type":"2","prefix":"release/2026-11-18.0/theme=buildings/type=building/"}
    if tok: p["continuation-token"]=tok
    s=requests.get(B,params=p,timeout=60).text
    keys+=re.findall(r"<Key>(.*?)</Key>.*?<Size>(\d+)</Size>",s)
    m=re.search(r"<NextContinuationToken>(.*?)</NextContinuationToken>",s)
    if not m: break
    tok=m.group(1)
json.dump(keys,open("/tmp/ov/keys.json","w"))
print(len(keys), sum(int(b) for _,b in keys)/1e9)
