# For Claude's session only (never in Actions): show what the trial kept. BOT_KEYS=<keys folder> python3 peek.py <id>
import sys,os,json;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import common as C
print(json.dumps(C.sget(sys.argv[1]),ensure_ascii=False,indent=1))
