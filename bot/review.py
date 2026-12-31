# The daily review of his data (his ask, 30 Dec 2026: «تكتشف الأخطاء ثم تخبرني… يوميا»), done by fixed checks with
# no AI at all, instead of a Claude session. The checks are those of /channel_private/daily-review.md.
# TRIAL (31 Dec 2026): sends nothing, changes nothing; keeps what it would have sent, locked, in u/<code>/s/review-<day>.
# A finding is told once, then again once a week while it stays (review-state keeps when each was told).
#   python3 review.py
import sys,os,json,time,datetime as dt
from zoneinfo import ZoneInfo
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import common as C
LEARNER='mvpnsygehd4wxg'          # the vision of the role «متعلّم»: book goals go under it (his rule, 30 Dec)
AR='٠١٢٣٤٥٦٧٨٩'
def ar(s): return ''.join(AR[int(c)] if c.isdigit() else c for c in str(s))
# each kind: (plain words, the same fully diacritized) for one finding and for more than one
SAY={
 'readOpen':  ('كتاب قرأته وهدفه أو مهمته ما زالت مفتوحة','كِتَابٌ قَرَأْتَهُ وَهَدَفُهُ أَوْ مُهِمَّتُهُ مَا زَالَتْ مَفْتُوحَةً','كتب قرأتها وأهدافها أو مهامها ما زالت مفتوحة','كُتُبٌ قَرَأْتَهَا وَأَهْدَافُهَا أَوْ مَهَامُّهَا مَا زَالَتْ مَفْتُوحَةً'),
 'notLearner':('هدف قراءة ليس تحت رؤية «متعلّم»','هَدَفُ قِرَاءَةٍ لَيْسَ تَحْتَ رُؤْيَةِ مُتَعَلِّمٍ','أهداف قراءة ليست تحت رؤية «متعلّم»','أَهْدَافُ قِرَاءَةٍ لَيْسَتْ تَحْتَ رُؤْيَةِ مُتَعَلِّمٍ'),
 'late':      ('مهمة فات موعدها أكثر من أسبوع','مُهِمَّةٌ فَاتَ مَوْعِدُهَا أَكْثَرَ مِنْ أُسْبُوعٍ','مهام فات موعدها أكثر من أسبوع','مَهَامُّ فَاتَ مَوْعِدُهَا أَكْثَرَ مِنْ أُسْبُوعٍ'),
 'rvLate':    ('كتاب في الاستذكار فات موعده','كِتَابٌ فِي الِاسْتِذْكَارِ فَاتَ مَوْعِدُهُ','كتب في الاستذكار فات موعدها','كُتُبٌ فِي الِاسْتِذْكَارِ فَاتَ مَوْعِدُهَا'),
 'dupName':   ('اسم مكرر في المشاريع أو الأهداف','اسْمٌ مُكَرَّرٌ فِي المَشَارِيعِ أَوِ الأَهْدَافِ','أسماء مكررة في المشاريع أو الأهداف','أَسْمَاءٌ مُكَرَّرَةٌ فِي المَشَارِيعِ أَوِ الأَهْدَافِ'),
 'oldYear':   ('هدف سنة مضت سنته وما زال مفتوحاً','هَدَفُ سَنَةٍ مَضَتْ سَنَتُهُ وَمَا زَالَ مَفْتُوحًا','أهداف سنين مضت وما زالت مفتوحة','أَهْدَافُ سِنِينَ مَضَتْ وَمَا زَالَتْ مَفْتُوحَةً'),
 'noVision':  ('هدف سنة بلا رؤية','هَدَفُ سَنَةٍ بِلَا رُؤْيَةٍ','أهداف سنة بلا رؤية','أَهْدَافُ سَنَةٍ بِلَا رُؤْيَةٍ'),
 'badNum':    ('أرقام لا تتفق في كتاب','أَرْقَامٌ لَا تَتَّفِقُ فِي كِتَابٍ','أرقام لا تتفق في كتب','أَرْقَامٌ لَا تَتَّفِقُ فِي كُتُبٍ'),
 'broken':    ('مهمة تشير إلى شيء محذوف','مُهِمَّةٌ تُشِيرُ إِلَى شَيْءٍ مَحْذُوفٍ','مهام تشير إلى أشياء محذوفة','مَهَامُّ تُشِيرُ إِلَى أَشْيَاءَ مَحْذُوفَةٍ'),
}
def hyear(day):                                      # the Hijri year (tabular), enough to tell a past year
    jd=day.toordinal()+1721424.5
    return int((30*(jd-1948439.5)+10646)//10631)
def checks(d,day):
    today=day.isoformat(); f=[]                      # (kind, fingerprint id, title)
    kg={g['id']:g for g in d.get('kgoals',[])}
    def opengoal(gid): g=kg.get(gid); return g and g.get('status','open')=='open'
    def chain(gid):
        seen=set()
        while gid in kg and gid not in seen: seen.add(gid); yield kg[gid]; gid=kg[gid].get('parent')
    tasks=d.get('tasks',[]); books={b['id']:b for b in d.get('books',[])}
    projs={p['id'] for p in d.get('projects',[])}
    for b in books.values():
        if b.get('status')=='read':
            if b.get('ygoal') and opengoal(b['ygoal']) and not any(o.get('ygoal')==b['ygoal'] and o.get('status')!='read' for o in books.values()) or any(t.get('bookId')==b['id'] and not t.get('done') and not t.get('left') and not (t.get('repeat') or {}).get('until') for t in tasks):
                f.append(('readOpen',b['id'],b.get('title')))
        if b.get('ygoal') in kg and opengoal(b['ygoal']) and not any(g['id']==LEARNER for g in chain(b['ygoal'])):
            f.append(('notLearner',b['ygoal'],b.get('title')))
        if b.get('rv') and b.get('rvDue') and b['rvDue']<today: f.append(('rvLate',b['id'],b.get('title')))
        p,n=b.get('page') or 0,b.get('pages') or 0
        if n and p>n or b.get('start') and b.get('end') and b['end']<b['start']: f.append(('badNum',b['id'],b.get('title')))
    week=(day-dt.timedelta(days=7)).isoformat()
    for t in tasks:
        if not t.get('repeat') and not t.get('done') and not t.get('left') and t.get('due') and t['due']<week:
            f.append(('late',t['id'],t.get('title')))
        if (t.get('projectId') and t['projectId'] not in projs) or (t.get('kgoal') and t['kgoal'] not in kg) or (t.get('bookId') and t['bookId'] not in books and not t.get('done')):
            f.append(('broken',t['id'],t.get('title')))
    seen={}
    for p in d.get('projects',[]):
        if not p.get('doneAt'): seen.setdefault(('p',(p.get('name') or '').strip()),[]).append(p['id'])
    for g in kg.values():
        if g.get('status','open')=='open' and g.get('level') in ('life','year'): seen.setdefault((g.get('level'),g.get('period',''),(g.get('text') or '').strip()),[]).append(g['id'])
    for k,ids in seen.items():
        if len(ids)>1 and k[-1]: f.append(('dupName','+'.join(sorted(ids)),k[-1]))
    gy,hy=day.year,hyear(day)
    for g in kg.values():
        if g.get('level')!='year' or g.get('status','open')!='open': continue
        per=g.get('period') or ''
        if per[:1]=='g' and per[1:].isdigit() and int(per[1:])<gy or per[:1]=='h' and per[1:].isdigit() and int(per[1:])<hy:
            f.append(('oldYear',g['id'],g.get('text')))
        if not g.get('parent'): f.append(('noVision',g['id'],g.get('text')))
    return f
def main():
    now=dt.datetime.now(ZoneInfo('Asia/Riyadh')); day=now.date()
    sid=f"review-{day.isoformat()}"
    if C.sget(sid) and '--again' not in sys.argv: print('already done'); return
    d=C.read_data(); found=checks(d,day)
    st=C.sget('review-state') or {'told':{},'ignore':[]}
    ign=set(st.get('ignore',[]))                      # what he settled (Claude adds to it from data-review-dec30 and the log)
    tell=[]
    for k,i,t in found:
        fp=k+':'+i
        if fp in ign: continue
        last=st['told'].get(fp)
        if not last or (day-dt.date.fromisoformat(last)).days>=7: tell.append((k,i,t)); st['told'][fp]=day.isoformat()
    keep={k+':'+i for k,i,_ in found}; st['told']={x:v for x,v in st['told'].items() if x in keep}
    by={}
    for k,i,t in tell: by.setdefault(k,[]).append(t)
    if not by:
        text='مراجعة اليوم: راجعت بياناتك اليوم: لا خلل.'; say='رَاجَعْتُ بَيَانَاتِكَ اليَوْمَ: لَا خَلَلَ.'
    else:
        parts=[];sparts=[]
        for k,ts in list(by.items())[:3]:
            one,sone,many,smany=SAY[k]; names='، '.join(f'«{x}»' for x in ts[:3] if x)
            parts.append((one if len(ts)==1 else many)+(': '+names if names else '')); sparts.append(sone if len(ts)==1 else smany)
        more=len(by)>3
        text='مراجعة اليوم: وجدت: '+'؛ و'.join(parts)+('؛ وغيرها في سجل المراجعة' if more else '')+'.'
        say='رَاجَعْتُ بَيَانَاتِكَ: وَجَدْتُ '+'، وَ'.join(sparts)+('، وَغَيْرَهَا' if more else '')+'. وَالتَّفْصِيلُ فِي نَصِّ التَّذْكِيرِ.'
    r={'text':ar(text),'say':say,'due':day.isoformat(),'time':'11:15','box':True}
    C.sput(sid,{'day':day.isoformat(),'ranAt':int(time.time()*1000),'found':found,'told':tell,'request':r})
    C.sput('review-state',st)
    C.NOTE.append(f'findings {len(found)}, told {len(tell)}')
    print('ok findings',len(found),'told',len(tell))
if __name__=='__main__': C.run(main,'review')
