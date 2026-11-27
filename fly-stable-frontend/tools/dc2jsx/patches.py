"""Manual edits on top of the generated views (re-applied after every emit)."""
import re,sys
R=sys.argv[1]
def edit(path,fn):
    p=R+path; s=open(p).read(); n=fn(s); assert n!=s, path; open(p,'w').write(n)
def auth(s):
    a='<div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "#FDFCFB" }}>'
    assert a in s; s=s.replace(a,'<div className="fs-auth" style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "#FDFCFB" }}>',1)
    a='<A href="#" style={{ fontWeight: "700", borderBottom: "2px solid #f59e0b", paddingBottom: "1px" }}>Forgot password?</A>'
    assert a in s; return s.replace(a,'<A href="mailto:ops@flystable.com?subject=Password%20reset%20request" style={{ fontWeight: "700", borderBottom: "2px solid #f59e0b", paddingBottom: "1px" }}>Forgot password?</A>')
def hero(s):
    m=re.search(r'<div style=\{\{ position: "absolute", inset: "0", background: "url\(\'/assets/hero-poster-v4.jpg\'\) center/cover no-repeat,linear-gradient\(([^"]+)\)" \}\}></div>',s); assert m
    s=s.replace(m.group(0),'<div style={{ position: "absolute", inset: "0", background: "linear-gradient('+m.group(1)+')" }}><Image src="/assets/hero-poster-v4.jpg" alt="" fill priority sizes="100vw" style={{ objectFit: "cover", objectPosition: "center" }} /></div>')
    return s.replace('import type { V }','import Image from "next/image";\nimport type { V }',1)
def social(s):
    i=s.index('<button className="s52dc7c9" onClick={v.google}'); j=s.index('</button>',i)+len('</button>')
    s=s[:i]+'<SocialSignIn onGoogle={v.google} onApple={v.apple} />'+s[j:]
    return s.replace('import { A } from "@/components/fly/A";','import { A } from "@/components/fly/A";\nimport { SocialSignIn } from "@/components/fly/SocialSignIn";',1)
def tutors(s):
    a='<article className="s4deca96" style={{'
    assert a in s; return s.replace(a,'<article className="s4deca96" data-swap={v.tSwap} style={{',1)
edit('/sections/Tutors.tsx',tutors)
edit('/AuthScreenView.tsx',auth)
edit('/AuthScreenView.tsx',social)
edit('/sections/Hero.tsx',hero)
print('patched')
