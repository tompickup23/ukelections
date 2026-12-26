"""Electors and councillors in each new ward, from the tables in the Boundary Commission's final reports.

    uv run python redrawn_totals.py      # reads redrawn-2026-12/text/rep/*.txt, writes redrawn-2026-12/lgbce_totals.json

Every ward must be found and the electors must add up to the report's own total, which is printed for checking.
"""
import json
import re

from redrawn_leap import norm
from redrawn_backtest_build import STORE

S = str(STORE / 'text/rep') + '/'
W=json.load(open('../../data/identity/wards-2027.json'))['wards']
C={'cu':'cumberland','so':'somerset','wf':'westmorland-and-furness','wi':'wirral'};out={}
for f,slug in C.items():
    L=open(S+f+'.txt',errors='replace').read().split('\n')
    end=next(i for i,l in enumerate(L) if re.match(r'\s*Totals\s',l)); names={norm(w['ward_name']):w for w in W if w['council_slug']==slug}
    rows=[]
    for i in range(end):
        m=re.match(r'^\s{0,5}(\d{1,2})\s+(.*?)\s+(\d)\s+([\d,]{3,7})\s+([\d,]{3,7})\s+-?\d+%',L[i])
        if m: rows.append([i,int(m[1]),m[2] if re.search('[A-Za-z]',m[2]) else '',int(m[3]),int(m[4].replace(',',''))])
        else:
            m=re.match(r'^\s{0,5}(\d{1,2})\s+(\d)\s+([\d,]{3,7})\s+([\d,]{3,7})\s+-?\d+%',L[i])
            if m: rows.append([i,int(m[1]),'',int(m[2]),int(m[3].replace(',',''))])
    # name: own text plus wrapped lines between this row and its neighbours
    res={}
    for k,(i,n,t,c,e) in enumerate(rows):
        lo=rows[k-1][0] if k else i-3; hi=rows[k+1][0] if k+1<len(rows) else min(end,i+4)
        def txt(a,b): return [L[j].strip() for j in range(a,b) if re.match(r'^\s{2,30}[A-Za-z&]',L[j]) and len(L[j].strip())<32 and not re.search(r'\d|ward|division|Number|council',L[j])]
        up,dn=txt(max(lo+1,i-2),i),txt(i+1,min(hi,i+3)); best=None
        for u in range(len(up)+1):
            for d in range(len(dn)+1):
                q=norm(' '.join(up[u:]+[t]+dn[:d]))
                if q in names: best=names[q]
        res[n]=(best and best['ward_name'],c,e,t)
    print(slug,len(rows),'of',len(names),'sum',sum(r[4] for r in rows),'unnamed',[(n,v) for n,v in res.items() if not v[0]],'missing nums',[n for n in range(1,len(names)+1) if n not in res])
    out[slug]={v[0]:{'n':v[2],'cllrs':v[1]} for v in res.values() if v[0]}
    print('  not found',[w for k,w in ((k,v['ward_name']) for k,v in names.items()) if w not in out[slug]])
    print('  seat clash',[(w['ward_name'],w['seats_up'],out[slug][w['ward_name']]['cllrs']) for w in names.values() if w['ward_name'] in out[slug] and w['seats_up']!=out[slug][w['ward_name']]['cllrs']])
json.dump(out,open(STORE / 'lgbce_totals.json', 'w'),indent=0)
