# The same as claude-manager/tools/plantoday.py (what is on him today from «خطِّط»), as a function for the bot.
# Keep the two the same: the trial compares this bot's reminders with the ones Claude's sessions send.
import datetime as dt
def plantoday(d,day,ticked=frozenset()):
    js=(day.weekday()+1)%7                      # 0 = Sunday, as in the app
    wk0=day-dt.timedelta(days=js)               # the week starts on Sunday
    roles={r['id']:r.get('name') for r in d.get('roles',[])}
    kg={g['id']:g for g in d.get('kgoals',[])}
    def role(t):
        g=kg.get(t.get('kgoal')); seen=0
        while g and seen<6:
            if g.get('roleId'): return roles.get(g['roleId'])
            g=kg.get(g.get('parent')); seen+=1
        return roles.get(t.get('roleId'))
    def closed(t):
        g=kg.get(t.get('kgoal')); seen=0
        while g and seen<6:
            if g.get('status') in ('done','dropped'): return True
            g=kg.get(g.get('parent')); seen+=1
        return False
    out=[]
    for t in d.get('tasks',[]):
        if t.get('left') or closed(t): continue
        c=t.get('completions') if isinstance(t.get('completions'),dict) else {}
        rep=t.get('repeat')
        if rep and t.get('kind')=='goal':
            if t.get('done'): continue
            s=rep.get('start'); u=rep.get('until') or t.get('until')
            if s and day.isoformat()<s or u and day.isoformat()>u: continue
            days=rep.get('days') or []
            per=rep.get('per')
            wdays=[wk0+dt.timedelta(days=i) for i in range(7) if i in days]
            doneWk=sum(1 for x in wdays if c.get(x.isoformat()))
            need=per or len(wdays)
            if js not in days and not per: continue
            if per and doneWk>=per and not c.get(day.isoformat()): continue
            out.append({'id':t.get('id'),'title':t.get('title'),'role':role(t),'time':t.get('time') or '','doneToday':bool(c.get(day.isoformat())),'week':f"{doneWk} of {need}"})
            if per: out[-1].update(weekly=True, speak='ومهمة في الأسبوع: '+t.get('title','').replace('(أسبوعي)','').strip())  # his words 30 Dec: a weekly task with no set day is spoken «ومهمة في الأسبوع …», «(أسبوعي)» not spoken
        elif not rep and not t.get('done') and t.get('due')==day.isoformat():
            out.append({'id':t.get('id'),'title':t.get('title'),'role':role(t),'time':t.get('time') or '','doneToday':False})
    for x in out:
        if x['id'] in ticked: x['doneToday']=True; x['tickedInWindow']=True
    out.sort(key=lambda x:(x['doneToday'],x['time'] or '99'))
    # memorising plans on their days, and the weekly review on Saturday, are spoken with today's tasks
    also=[]
    for hp in d.get('hplans',[]):
        n=len([x for x in (hp.get('text') or '').split('\n') if x.strip()])
        if hp.get('doneAt') or js not in (hp.get('days') or []) or (n and hp.get('pos',0)>=n): continue
        if (hp.get('log') or {}).get(day.isoformat()): continue
        a=hp.get('pos',0)+1; b=min(a+hp.get('portion',1)-1, n or 10**6)
        also.append(f"حفظ «{hp.get('title')}»: الآيات {a}–{b}")
    if js==6 and not any(w.get('id','').endswith(wk0.isoformat()) and w.get('review') for w in d.get('weeks',[])):
        also.append("مراجعة الأسبوع في «خطِّط»")
    return {'day':day.isoformat(),'items':out,'alsoSay':also}
