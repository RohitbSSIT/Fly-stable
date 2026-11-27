import json,re,sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import dc2jsx as C
N=json.load(open(__import__('os').environ.get('PARTS','new_parts.json')))
OUT='gen'; os.makedirs(OUT,exist_ok=True)
names={'header':'SiteHeader','sc-if':'MobileMenu','home':'Hero','about':'Welcome','subjects':'Subjects','features':'Features','roadmap':'Roadmap','rental':'Rental','mentors':'Mentors','tutors':'Tutors','news':'News','plan':'Plan','faq':'Faq','enroll':'FinalCall','footer':'SiteFooter'}
used={}
for k,comp in names.items():
    frag=N[k]
    frag=re.sub(r'<!--\s*[A-Z][^>]*-->\s*$','',frag.strip())  # trailing next-section comment
    frag=frag.replace('url(&quot;852790e1-fb37-409b-9c7c-571300fb9467&quot;)',"url('/assets/hero-poster-v4.jpg')")
    if k=='sc-if': frag=frag.split('<main>')[0]
    if k=='footer': frag=frag.split('</x-dc>')[0]
    C.USED_TOP.clear()
    jsx=C.convert(frag)
    used[comp]=sorted(C.USED_TOP)
    open(f'{OUT}/{comp}.jsx','w').write(jsx)
open(f'{OUT}/states.css','w').write('\n'.join(sorted(C.STATE_CSS.values()))+'\n')
json.dump(used,open(f'{OUT}/used.json','w'),indent=1)
print(json.dumps(used))
print(len(C.STATE_CSS),'state rules')
# auth page
C.USED_TOP.clear()
a=open('auth/body.html').read().replace('</x-dc>','')
open(f'{OUT}/AuthScreenView.jsx','w').write(C.convert(a))
print('AUTH', sorted(C.USED_TOP))
open(f'{OUT}/states.css','w').write('\n'.join(sorted(C.STATE_CSS.values()))+'\n')
