import datetime, gzip, hashlib, sqlite3, pathlib, json, sys
source = pathlib.Path.home()/'Library/Group Containers/group.com.apple.notes/NoteStore.sqlite'
def report(kind, error, trace):
    if isinstance(error, PermissionError):
        sys.exit(71)
    if isinstance(error, FileNotFoundError):
        sys.exit(72)
    if isinstance(error, sqlite3.OperationalError):
        sys.exit(74)
    sys.exit(73)
sys.excepthook = report
with source.open("rb"):
    pass
db=sqlite3.connect(source.as_uri()+'?mode=ro', uri=True)
def field(data,key):
    at=0
    def number():
        nonlocal at
        v=0
        for n in range(10):
            b=data[at]
            at+=1
            v|=(b&127)<<(7*n)
            if b<128:return v
        raise ValueError()
    while at<len(data):
        t=number()
        if t%8==0:number()
        elif t%8==2:
            size=number()
            raw=data[at:at+size]
            if len(raw)!=size:raise ValueError()
            at+=size
            if t>>3==key:return raw
        else:raise ValueError()
    raise ValueError()
db.row_factory=sqlite3.Row
db.execute("begin")
folders={r["pk"]:dict(r) for r in db.execute("""select f.z_pk pk,f.zidentifier id,f.zparent parent,f.ztitle2 title,a.zname account
from ziccloudsyncingobject f join ziccloudsyncingobject a on a.z_pk=f.zaccount8
where f.z_ent=(select z_ent from z_primarykey where z_name='ICFolder')
and f.zfoldertype=0 and not coalesce(f.zmarkedfordeletion,0) and not coalesce(a.zmarkedfordeletion,0)""")}
def path(f,seen):
    if f["pk"] in seen: raise ValueError()
    return (path(folders[f["parent"]],seen+[f["pk"]]) if f["parent"] else f["account"] or "Apple Notes")+" / "+f["title"]
def timestamp(value):
    if value is None: return None
    return datetime.datetime.fromtimestamp(value+978307200,datetime.timezone.utc).isoformat()
selected=set(sys.argv[1:])
known=json.loads(sys.stdin.read() or "{}")
notes=[]
for f in folders.values():
    f["label"]=path(f,[])
    if f["id"] not in selected: continue
    for ident,raw,created,modified in db.execute("""select n.zidentifier,d.zdata,n.zcreationdate3,n.zmodificationdate1 from ziccloudsyncingobject n join zicnotedata d on d.znote=n.z_pk
    where n.zfolder=? and not coalesce(n.zispasswordprotected,0) and not coalesce(n.zmarkedfordeletion,0)""",(f["pk"],)):
        if not raw: raise ValueError()
        fingerprint=hashlib.sha256(raw).hexdigest()
        body=None
        if known.get(ident)!=fingerprint:
            body=field(field(field(gzip.decompress(raw),2),3),2).decode()
        notes.append(dict(id=ident,createdAt=timestamp(created),modifiedAt=timestamp(modified),folder=f["id"],fingerprint=fingerprint,body=body))
print(json.dumps(dict(folders=list(folders.values()),notes=notes),ensure_ascii=False))
