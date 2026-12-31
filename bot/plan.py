# The plan reminder of one window, written by «ذكاء المطوّرين» (the Anthropic API on his developer credit) instead of
# a Claude session. Same steps and rules as the scheduled task it shadows (Claude's prompt, 30-31 Dec 2026).
# TRIAL (his words 31 Dec: «حسنًا، افعل هذا، المهم أن لا تقع في خطأ»): it sends NOTHING to his phone and writes
# NOTHING in his data. It keeps what it would have sent, locked, in u/<code>/s/plan-<day>-<key>, for comparing.
#   python3 plan.py <key m|n|e|l>
import sys,os,json,re,time,datetime as dt
from zoneinfo import ZoneInfo
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import common as C
from plantoday import plantoday
WIN={'m':('08:00','11:30'),'n':('12:00','15:30'),'e':('16:00','19:30'),'l':('20:00','23:00')}
SYSTEM='''أنت تكتب تذكيراً ناطقاً واحداً لصاحب تطبيق «الوعي الشخصي» بما بقي عليه اليوم من خططه. يتكرر كل نصف ساعة، فاجعله جملتين أو ثلاثاً.
قواعده الدائمة (بلفظه): صوت هادئ يقول الأمر وينتهي، بلا مقدمة ولا تبشير ولا مدح ولا تهنئة، ولا تذكر اسمه أبداً، وخاطبه بصيغة المذكّر.
- اذكر ما بقي عليه اليوم بأسمائه مختصرة (الأهم أولاً: الكتابة والقراءة والدراسة، ثم غيرها باختصار). ما كان doneToday صحيحاً أو أنجزه (في done_now) لا تذكره. ولا تذكر كتاباً حاله «مقروء».
- المهمة الأسبوعية (weekly): بعد مهام اليوم؛ في text بعنوانها و«(أسبوعي)»، وفي say لا تُنطق كلمة «أسبوعي» بل كما في speak: «ومهمة في الأسبوع: …».
- alsoSay (مثل الحفظ ومراجعة الأسبوع) اذكرها في text وsay مع مهام اليوم، ولا تضعها في plan.items.
- إن أنجز كل شيء فجملة واحدة تقول ذلك. واختمه بـ«وما أنجزته قله لي من هذه النافذة.» لا آليات ولا تقنية.
- say: النص نفسه مشكولاً بالتشكيل التام الكامل (كل حرف بحركته)، والأرقام فيه بالحروف. text: بلا تشكيل، والأرقام أرقام عربية (١٢٣).
- plan_items: لكل مهمة من items لم تُنجز (لا doneToday ولا في done_now): {"id","t": اسمها مختصراً بلا تشكيل (وللأسبوعية معه «(أسبوعي)»), "say": اسمها نفسه مشكولاً تشكيلاً تاماً (وللأسبوعية «وَمُهِمَّةٌ فِي الأُسْبُوعِ: …» بلا كلمة أسبوعي)}.
- done_now: من comments (كلامه الجديد بعد التذكيرات) ما قال صراحة إنه أنجزه اليوم من items، بمعرّفاتها. لا تضع إلا ما قاله صراحة، وما لم تجد له مكاناً بيقين فاتركه، واذكره في unsure.
أجب بكائن JSON وحده، بلا أي كلام قبله أو بعده: {"text":"…","say":"…","plan_items":[…],"done_now":["<id>"],"unsure":["…"]}'''
HEAD='بَاقٍ عَلَيْكَ اليَوْمَ مِنْ خِطَطِكَ:'; TAIL='وَمَا أَنْجَزْتَهُ قُلْهُ لِي مِنْ هَذِهِ النَّافِذَةِ.'; ALL='أَنْجَزْتَ مَا عَلَيْكَ اليَوْمَ مِنْ خِطَطِكَ.'
def main():
    key=sys.argv[1]; a,b=WIN[key]
    now=dt.datetime.now(ZoneInfo('Asia/Riyadh')); day=now.date()
    sid=f"plan-{day.isoformat()}-{key}"
    if C.sget(sid) and '--again' not in sys.argv: print('already done',sid); return
    am,bm=[int(x[:2])*60+int(x[3:]) for x in (a,b)]
    times=[f"{m//60:02d}:{m%60:02d}" for m in range(am,bm+1,30) if m>now.hour*60+now.minute]
    rec={'key':key,'day':day.isoformat(),'ranAt':int(time.time()*1000),'times':times}
    if not times: rec['skip']='no times left'; C.sput(sid,rec); print('no times left'); return
    d=C.read_data()
    # for comparing: the reminders Claude's sessions sent that are still in his data (prune deletes them once past)
    rec['claude_sent']=[{k:r.get(k) for k in ('id','due','times','time','text')} for r in d.get('reminders',[]) if r.get('by')=='claude']
    try: tk=C.ticks(day.isoformat(),d.get('at'))
    except Exception as e: tk=set(); C.NOTE.append('ticks not read: '+type(e).__name__)
    pt=plantoday(d,day,tk)
    st=C.sget('plan-state') or {}
    last=st.get('commentsAt',0)
    cm=[x for x in C.comments() if x[0]>last]
    new=[{'reminder':rt[:200],'words':t} for at,rt,t in cm]
    user=json.dumps({'day':pt['day'],'items':pt['items'],'alsoSay':pt['alsoSay'],'comments':new},ensure_ascii=False)
    rules=C.sget('plan-rules')                    # Claude's changed instructions, if any
    txt,usage,model=C.claude(rules.get('system') if rules else SYSTEM,user)
    m=re.search(r'\{.*\}',txt,re.S)
    if not m: raise ValueError('no JSON in the answer')
    out=json.loads(m.group(0))
    ids={x['id'] for x in pt['items']}
    done=[i for i in out.get('done_now',[]) if i in ids]
    items=[x for x in out.get('plan_items',[]) if x.get('id') in ids and x['id'] not in done]
    r={'text':out['text'],'say':out['say'],'due':day.isoformat(),'times':times,
       'plan':{'day':day.isoformat(),'items':items,'head':HEAD,'tail':TAIL,'all':ALL}}
    rec.update(request=r,would_tick=done,unsure=out.get('unsure',[]),comments=new,usage=usage,model=model,input=json.loads(user))
    if out.get('unsure'): C.NOTE.append('unsure: '+' | '.join(out['unsure'])[:400])
    if len(items)<len([x for x in pt['items'] if not x['doneToday']])-len(done): C.NOTE.append('some open items missing from plan_items')
    C.sput(sid,rec)
    if cm: st['commentsAt']=max(x[0] for x in cm); C.sput('plan-state',st)
    print('ok',sid,'items',len(items),'tokens',usage.get('input_tokens'),usage.get('output_tokens'))
if __name__=='__main__': C.run(main,'plan-'+sys.argv[1])
