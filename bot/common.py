# Shared by the bot scripts (his ask, 31 Dec 2026: «ذكاء المطوّرين» takes over the daily runs from Claude's sessions,
# first as a silent trial beside them). No secret lives in this repository: the two keys
# are GitHub secrets he puts himself: FIREBASE_KEY (a key he makes in Firebase) and ANTHROPIC_API_KEY. His space is
# found by the hash of its code, so the code itself is in no secret and no file.
# Nothing personal is ever printed: this repository and its Actions logs are public. Results go to Firestore, locked.
import json,os,sys,time,base64,gzip,hashlib,subprocess,tempfile,urllib.request,urllib.parse
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
H=os.path.dirname(os.path.abspath(__file__))
CODE_HASH='0653ab211d0c92f7'                         # sha256 of his phone code, first 16 hex: picks his space, reveals nothing
def _bundle():
    p=os.environ.get('BOT_KEYS')                       # a local run (Claude's session): the keys folder
    if p:
        return {'sa':json.load(open(os.path.join(p,'service-account.json'))),'code':open(os.path.join(p,'code.txt')).read().strip()}
    return {'sa':json.loads(os.environ['FIREBASE_KEY']),'code':None}   # GitHub secret: a key he made himself in Firebase
B=_bundle(); SA=B['sa']; CODE=B['code']
_tok=[None,0]
NOTE=[]                                             # short lines for the shared log (no personal data needed)
def token():
    if _tok[0] and time.time()<_tok[1]: return _tok[0]
    b=lambda d:base64.urlsafe_b64encode(d).rstrip(b'=')
    h=b(json.dumps({"alg":"RS256","typ":"JWT"}).encode());now=int(time.time())
    c=b(json.dumps({"iss":SA["client_email"],"scope":"https://www.googleapis.com/auth/cloud-platform","aud":SA["token_uri"],"iat":now,"exp":now+3600}).encode())
    fd,p=tempfile.mkstemp();os.write(fd,SA["private_key"].encode());os.close(fd)
    try: sig=subprocess.run(["openssl","dgst","-sha256","-sign",p],input=h+b'.'+c,capture_output=True).stdout
    finally: os.remove(p)
    r=urllib.request.urlopen(SA["token_uri"],urllib.parse.urlencode({"grant_type":"urn:ietf:params:oauth:grant-type:jwt-bearer","assertion":(h+b'.'+c+b'.'+b(sig)).decode()}).encode(),timeout=30)
    _tok[0]=json.load(r)["access_token"]; _tok[1]=time.time()+3000; return _tok[0]
def _find_code():                                    # his space is the one whose code has CODE_HASH
    u="https://firestore.googleapis.com/v1/projects/alwaei-75923/databases/(default)/documents/u?showMissing=true&pageSize=300"
    for x in json.load(urllib.request.urlopen(urllib.request.Request(u,headers={'Authorization':'Bearer '+token()}),timeout=30)).get('documents',[]):
        k=x['name'].rsplit('/',1)[1]
        if hashlib.sha256(k.encode()).hexdigest()[:16]==CODE_HASH: return k
    raise RuntimeError('his space not found')
if not CODE: CODE=_find_code()
BASE=f"https://firestore.googleapis.com/v1/projects/alwaei-75923/databases/(default)/documents/u/{CODE}/"
KEY=hashlib.pbkdf2_hmac('sha256',CODE.encode(),b'alwaei-claude-data',150000,32)   # as ccd.py
def req(path,data=None,method=None):
    h={'Authorization':'Bearer '+token(),'Content-Type':'application/json'}
    r=urllib.request.urlopen(urllib.request.Request(BASE+path,data=json.dumps(data).encode() if data is not None else None,headers=h,method=method),timeout=60)
    return json.load(r)
def lock(obj):
    iv=os.urandom(12);return iv+AESGCM(KEY).encrypt(iv,gzip.compress(json.dumps(obj,ensure_ascii=False).encode()),None)
def unlock(b):
    return json.loads(gzip.decompress(AESGCM(KEY).decrypt(b[:12],b[12:],None)))
def read_data():                                     # his data now, as ccd.py read
    m=req('d/m')['fields'];n=int(m['n']['integerValue'])
    b=b''.join(base64.b64decode(req(f'd/{i}')['fields']['b']['bytesValue']) for i in range(n))
    d=unlock(b);d['_sentAt']=int(m['at']['integerValue']);return d
def comments():                                      # as comments.py: [(at ms, reminder text, his words)]
    d=req('c?pageSize=300'); out=[]
    for x in d.get('documents',[]):
        f=x['fields'];out.append((int(f.get('at',{}).get('integerValue','0')),f.get('rt',{}).get('stringValue',''),f.get('t',{}).get('stringValue','')))
    return sorted(out)
def ticks(day,after):                                # ticks from the reminder window since his data was uploaded
    s=set()
    for x in req('k?pageSize=300').get('documents',[]):
        f=x['fields']
        if f.get('d',{}).get('stringValue')==day and int(f.get('at',{}).get('integerValue','0'))>int(after or 0): s.add(f.get('i',{}).get('stringValue'))
    return s
# the bot's own locked notes in u/<code>/s/<id> (the app never reads them; the service account bypasses the rules)
def sget(sid):
    try: return unlock(base64.b64decode(req('s/'+sid)['fields']['b']['bytesValue']))
    except urllib.error.HTTPError as e:
        if e.code==404: return None
        raise
def sput(sid,obj):
    req('s/'+sid,{'fields':{'b':{'bytesValue':base64.b64encode(lock(obj)).decode()},'at':{'integerValue':str(int(time.time()*1000))}}},'PATCH')
def claude(system,user,model=None,max_tokens=8000):
    model=model or os.environ.get('BOT_MODEL') or 'claude-sonnet-5-6'
    body={'model':model,'max_tokens':max_tokens,'system':[{'type':'text','text':system,'cache_control':{'type':'ephemeral'}}],
          'messages':[{'role':'user','content':user}]}
    r=urllib.request.Request('https://api.anthropic.com/v1/messages',json.dumps(body).encode(),
        {'x-api-key':os.environ['ANTHROPIC_API_KEY'].strip(),'anthropic-version':'2023-06-01','content-type':'application/json'})
    d=json.load(urllib.request.urlopen(r,timeout=180))
    if d.get('stop_reason') not in ('end_turn','stop_sequence'): raise RuntimeError('model stopped: '+str(d.get('stop_reason')))
    txt=''.join(p.get('text','') for p in d.get('content',[]) if p.get('type')=='text')
    return txt,d.get('usage',{}),model
def run(main,name):                                  # public logs: only the kind of error, never its words
    try: main(); ok=True; err=''
    except BaseException as e:
        ok=False; err=f"{type(e).__name__} {getattr(e,'code','')}"; print('FAILED:',err)
    # the shared log (his choice, 31 Dec 2026): what each run did, where it stumbled, what it did not understand;
    # Claude reads it in one light look a day and answers by changing the instructions (s/plan-rules)
    try:
        e={'job':name,'ok':ok,'err':err,'at':int(time.time()*1000),'note':NOTE}
        sput('last-'+name,e); lg=sget('log') or []; sput('log',(lg+[e])[-80:])
    except BaseException: pass
    if not ok: sys.exit(1)
