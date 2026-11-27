import re,os,sys,json
G='gen'; OUT=sys.argv[1]; os.makedirs(OUT+'/sections',exist_ok=True)
names=sys.argv[2].split(',') if len(sys.argv)>2 else ['SiteHeader','MobileMenu','Hero','Welcome','Subjects','Features','Roadmap','Rental','Mentors','Tutors','News','Plan','Faq','FinalCall','SiteFooter','AuthScreenView']
def post(name,s):
    s=re.sub(r'<a(?=[\s>])','<A',s); s=s.replace('</a>','</A>')
    # controlled inputs: design uses onInput; React wants onChange
    s=re.sub(r'(<(?:input|textarea)[^>]*?)\bonInput=',r'\1onChange=',s)
    if name=='Rental':
        s=s.replace('<span style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "8px 12px", borderRadius: "999px", background: "#F8FAFC"','<span className="fs-chip-ivory" style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "8px 12px", borderRadius: "999px", background: "#F8FAFC"')
    if name=='News':
        s=re.sub(r'<A (?=[^>]*background: "#F8FAFC")',r'<A className="fs-card-ivory" ',s)
    if name=='Faq':
        s=re.sub(r'<div (className="[^"]*" )?(?=[^>]*borderRadius: "22px", border: `1px solid \$\{f\.cbd\}`)', lambda m: '<div className={`'+((m.group(1) or '').replace('className="','').replace('" ','')+' fs-faq-item ${f.cbg === "#F8FAFC" ? "is-closed" : ""}').strip()+'`} ',s)
    # merge duplicate className attributes produced by the marker step
    def merge(m):
        tag=m.group(0)
        cls=re.findall(r'className=(?:"([^"]*)"|\{`([^`]*)`\})',tag)
        if len(cls)<2: return tag
        parts=' '.join(a or b for a,b in cls)
        tag=re.sub(r'\s*className=(?:"[^"]*"|\{`[^`]*`\})','',tag)
        val='{`'+parts+'`}' if '${' in parts else '"'+parts+'"'
        return re.sub(r'^<(\w[\w-]*)',lambda mm:f'<{mm.group(1)} className={val}',tag,1)
    s=re.sub(r'<[A-Za-z][\w-]*(?:\s+[^<>]*?)?>',merge,s)
    return s
for n in names:
    s=post(n,open(f'{G}/{n}.jsx').read())
    imps=['import { Fragment } from "react";'] if 'Fragment' in s else []
    if '<A' in s: imps.append('import { A } from "@/components/fly/A";')
    if 'v.' in s or n=='AuthScreenView': imps.append('import type { V } from "@/components/fly/types";')
    anyc='/* eslint-disable @typescript-eslint/no-explicit-any */\n' if ': any' in s else ''
    sig='{ v }: { v: V }' if 'v.' in s else ''
    if n=='AuthScreenView':
        s=s.replace('ref={v.heroRef}','ref={heroRef}').replace('ref={v.skyRef}','ref={skyRef}')
        sig='{ v, heroRef, skyRef }: { v: V; heroRef: RefObject<HTMLElement | null>; skyRef: RefObject<HTMLCanvasElement | null> }'
        imps.insert(0,'import type { RefObject } from "react";')
    if n=='Mentors':
        s=s.replace('aria-expanded={m.exp}','data-expanded={m.exp}')
    body=f'''{anyc}// Generated from the Claude Design handoff "Fly Stable Final" by dc2jsx, then reviewed.
// Inline styles are the design's own; hover/focus/active states live in src/styles/design-states.css.
{chr(10).join(imps)}

export function {n}({sig}) {{
  return (
    <>
{s}
    </>
  );
}}
'''
    dest=OUT+('/AuthScreenView.tsx' if n=='AuthScreenView' else f'/sections/{n}.tsx')
    open(dest,'w').write(body)
print('ok')
