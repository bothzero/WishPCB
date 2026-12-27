"""Read back an unmodified WishPCB revision with the optional Pro 4.1.140 CLI.
Only opens a private, offline copy. No login or cloud API is needed on the tested build.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse, base64, hashlib, io, json, os, re, shutil, subprocess, sys, time, zipfile

def sha(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()

def require(ok, msg):
    if not ok:
        raise ValueError(msg)

def read(file):
    return json.loads(file.read_text(encoding="utf-8-sig"))

def write(file, obj):
    file.write_bytes((json.dumps(obj, ensure_ascii=False, indent=2)+"\n").encode())

def manifest(src):
    result = read(src/"review.json")
    require(result.get("pass") is True and result["version"] == 1 and result["cols"] in (2,3),
            "Only passed four-key and six-key revisions are supported")
    project = src/"WishKeys"
    expected = {"WishKeys.eprj3","pcb/Board.epcb2","sch/Wish/01 Circuit.esch2","sch/Wish/Wish.ecfg","sch/Wish/Wish.evar"}
    require(set(result["files"]) == expected, "Unexpected manifest")
    entries = list(project.rglob("*"))
    for p in [project] + entries:
        require(not p.is_symlink() and not getattr(p,"is_junction",lambda:False)(), "No links allowed")
    actual = {p.relative_to(project).as_posix():sha(p) for p in entries if p.is_file()}
    require(actual == result["files"], "Project changed since generator approval")
    profile = read(project/"WishKeys.eprj3")["profile"]
    for key, item in (("pcb","pcbs"),("sheet","sheets")):
        uid = result["paths"][key]
        require(re.fullmatch("[a-fA-F0-9]{16,64}", uid) and list(profile[item]) == [uid], "Bad document ID")
    return result

OPEN = """
const ctl=eda.dmt_EditorControl;
async function activate(id){
 const tab=await ctl.openDocument(id);
 if(!tab||!await ctl.activateDocument(tab)||!await ctl.waitForDocumentReady(tab,45000))
  throw Error("Unable to activate document");
}
"""
CHECK = OPEN + """
await activate("__PCB__");
const drc=await eda.pcb_Drc.check(true,false,true);
const file=await eda.pcb_ManufactureData.getNetlistFile("WishKeys");
const pcb=await file.text();
const vias=(await eda.pcb_PrimitiveVia.getAll()).length;
await activate("__SHEET__");
const barrier=await eda.sch_Document.waitForAllDocsConsistent({timeoutMs:50000});
if(!barrier.ok)throw Error("Schematic has pending changes");
const erc=await eda.sch_Drc.check(true,false,true);
const sch=await eda.sch_Netlist.getNetlist();
return {sch,pcb,drc,erc,vias};
"""
EXPORT = OPEN + """
async function encode(file){
 const buf=new Uint8Array(await file.arrayBuffer());
 const abc="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
 let text="";
 for(let i=0;i<buf.length;i+=3){
  const k=buf[i]<<16|(buf[i+1]||0)<<8|(buf[i+2]||0);
  text+=abc[k>>>18]+abc[(k>>>12)&63]+(i+1<buf.length?abc[(k>>>6)&63]:"=")+(i+2<buf.length?abc[k&63]:"=");
 }
 return text;
}
await activate("__SHEET__");
const pdf=await encode(await eda.sch_ManufactureData.getExportDocumentFile("WishKeys","PDF",undefined,"Current Schematic"));
await activate("__PCB__");
const cam=await encode(await eda.pcb_ManufactureData.getGerberFile("WishKeys_2L"));
const project=await encode(await eda.sys_FileManager.getProjectFile("WishKeys",undefined,"epro2"));
return {pdf,cam,project};
"""

def nets(data):
    table={}
    for obj in json.loads(data)["components"].values():
        ref=obj["props"]["Designator"]
        require(ref not in table,"Repeated designator")
        table[ref]={k:p.get("net") or "" for k,p in obj["pinInfoMap"].items()}
    return table

def run(cli, source, dest):
    src=source.resolve()
    out=dest.resolve()
    require(not out.exists() and not out.is_relative_to(src), "Choose a fresh output outside the input")
    data=manifest(src)
    project=src/"WishKeys"
    def call(*args, timeout=125):
        proc=subprocess.run([cli,*map(str,args)],capture_output=True,timeout=timeout,
                            creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
        result=json.loads(proc.stdout.decode("utf-8-sig"))
        if not result.get("ok"):
            raise RuntimeError(str(result.get("error","Pro CLI command failed"))[:320])
        return result["value"]
    out.parent.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory(dir=out.parent,prefix="wp-check-") as folder:
        tmp=Path(folder)
        target=tmp/"export"
        target.mkdir()
        copy=tmp/"WishKeys"
        shutil.copytree(project,copy)
        for name, checksum in data["files"].items():
            require(sha(copy/name)==checksum,"Copy failed verification")
        sid=call("open","--path",copy/"WishKeys.eprj3","--headless","--mode","offline")["sessionId"]
        try:
            def invoke(name,cmd,seconds=115):
                script=tmp/(name+".js")
                script.write_bytes(cmd.replace("__PCB__",data["paths"]["pcb"]).replace("__SHEET__",data["paths"]["sheet"]).encode())
                return call("invoke","--session",sid,"--code-file",script,"--timeout",seconds*1000,timeout=seconds+10)
            for _ in range(12):
                time.sleep(1.5)
                try:
                    available=invoke("ready","return await eda.dmt_Pcb.getAllPcbsInfo()",20)
                    if any(p["uuid"]==data["paths"]["pcb"] for p in available):break
                except (RuntimeError,TypeError):
                    continue
            else:
                raise RuntimeError("PCB did not become ready")
            raw=invoke("read",CHECK)
            sch,pcb=nets(raw["sch"]),nets(raw["pcb"])
            expected={}
            for ref,pin,a,b in data["pins"]:
                require(a==b,"Bad approval record")
                expected.setdefault(ref,{})[pin]=a
            count=sum(len(p) for p in sch.values())
            require(len(sch)==2*data["cols"]+1 and count==10*data["cols"]+1, "Part or pin count changed")
            require(expected==sch==pcb, "Native netlists disagree with intended nets")
            require(raw["drc"]==[] and raw["erc"]==[] and raw["vias"]==0,
                    "Pro returned issues: "+str((raw["drc"],raw["erc"],raw["vias"]))[:260])
            files=invoke("export",EXPORT)
            for item,name in [("pdf","WishKeys.pdf"),("cam","WishKeys_Gerber.zip"),("project","WishKeys.epro2")]:
                buf=base64.b64decode(files[item],validate=True)
                if item=="pdf":
                    require(buf.startswith(b"%PDF-") and b"%%EOF" in buf[-1024:],"Incomplete PDF")
                else:
                    with zipfile.ZipFile(io.BytesIO(buf)) as archive:
                        require(archive.testzip() is None,"Bad archive")
                        names=set(archive.namelist())
                        if item=="cam":
                            require({"Gerber_TopLayer.GTL","Gerber_BottomLayer.GBL","Gerber_BoardOutlineLayer.GKO","Drill_PTH_Through.DRL"}<=names,"Incomplete CAM")
                        else:
                            require("project2.json" in names and any(v.endswith(".epru") for v in names),"No design in archive")
                (target/name).write_bytes(buf)
        finally:
            call("session","close","--session",sid)
        require(manifest(src)==data,"Original was changed during native review")
        report=dict(offline=True,boardDRC=raw["drc"],schematicERC=raw["erc"],pins=count,viaCount=raw["vias"],
                    components=len(sch),nets=sch,source=sha(src/"review.json"),files={f.name:sha(f) for f in target.iterdir()})
        write(target/"editor.json",report)
        target.rename(out)
    print("PASS native",len(sch),"parts",count,"pins","ERC 0 DRC 0",out.name)

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("source",type=Path)
    p.add_argument("destination",type=Path)
    p.add_argument("--cli",default=os.environ.get("EDA_CLI"))
    options=p.parse_args()
    if not options.cli:p.error("Supply --cli <pro executable> or EDA_CLI")
    try:run(options.cli,options.source,options.destination)
    except Exception as e:
        print(str(e)[:450],file=sys.stderr)
        raise SystemExit(1)

