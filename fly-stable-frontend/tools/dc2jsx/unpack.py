import sys,re,json,base64,gzip,os
src=open(sys.argv[1],encoding='utf-8').read(); out=sys.argv[2]
def block(t):
    m=re.search(r'<script type="__bundler/'+t+r'">(.*?)</script>',src,re.S); return m.group(1) if m else None
man=json.loads(block('manifest')); tpl=json.loads(block('template'))
ext=block('ext_resources'); print('ext',ext[:500] if ext else None)
open(os.path.join(out,'template.html'),'w').write(tpl)
for u,e in man.items():
    b=base64.b64decode(e['data'])
    if e.get('compressed'): b=gzip.decompress(b)
    ext_={'application/javascript':'js','text/css':'css','image/jpeg':'jpg','image/png':'png','text/html':'html'}.get(e['mime'],e['mime'].split('/')[-1])
    open(os.path.join(out,f"{u}.{ext_}"),'wb').write(b); print(u,e['mime'],len(b))
