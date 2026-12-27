'use strict';
// EDA geometry inputs are millimetres on the board, editor units on the sheet.
const E=require('../third_party/eprj3/eprj3');
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const mil=n=>+(n/0.0254).toFixed(5);
const oid=name=>crypto.createHash('sha256').update('WishPCB/v1/'+name).digest('hex').slice(0,16);
const style={strokeColor:null,strokeStyle:'SOLID',fillColor:null,strokeWidth:1,fillStyle:'NONE'};
function rect(x1,y1,x2,y2){
 return {type:'RECT',body:{...style,dotX1:x1,dotY1:y1,dotX2:x2,dotY2:y2,radiusX:0,radiusY:0,rotation:0}};
}
function change(lines,fn){
 return lines.map(l=>{const r=E.parseRecord(l);if(!r||!r.body)return l;fn(r.body,r);return E.formatRecord(r.head,r.body)});
}
function buildLibrary(p,def){
 const {id,title,body,pins,pads,box,designator}=def;
 const source=E.makeSource(oid(id)+oid('source/'+id),p.index.owner_uuid);
 const basic={client:p.client,ms:p.ms(),source,designator:designator+'?'};
 const symbolUuid=oid('sym/'+id),footprintUuid=oid('fp/'+id),deviceUuid=oid('dev/'+id);
 const symbol=E.buildSymbolDoc({...basic,uuid:symbolUuid,title:id,name:title,bbox:box,graphics:def.graphics||[rect(...box)],pins});
 const nums=new Map();const pinAttr=new Map();
 for(const line of symbol){const t=E.parseRecord(line);if(t.type==='PIN')nums.set(t.id,t.body);if(t.type==='ATTR'&&t.body.key==='Pin Number')pinAttr.set(t.body.parentId,t.body.value)}
 const symbolDoc=change(symbol,(a,{type})=>{
  if(type!=='ATTR'||!nums.has(a.parentId))return;
  const pt=nums.get(a.parentId),right=pt.rotation===180;
  if(a.key==='Pin Number'){Object.assign(a,{x:pt.x+(right?-5:5),y:pt.y+1,fontSize:5.4,valueVisible:true,align:'CENTER_BOTTOM'})}
  if(a.key==='Pin Name'&&def.pinNames){Object.assign(a,{x:pt.x+(right?-14:14),y:pt.y,fontSize:5.2,valueVisible:true,align:right?'RIGHT_MIDDLE':'LEFT_MIDDLE'})}
 });
 const fp=E.buildFootprintDoc({...basic,uuid:footprintUuid,title:id,outline:E.rectPath(...body.map(mil)),
  silks:(def.silk||[]).map(v=>({width:mil(.16),path:v.map(t=>typeof t==='number'?mil(t):t)})),
  pads:pads.map(([num,x,y,w,h,drill])=>({num:String(num),x:mil(x),y:mil(y),width:mil(w),height:mil(h),hole:drill?mil(drill):0}))});
 const attrs={};for(let l of fp.lines){const r=E.parseRecord(l);if(r.type==='ATTR')attrs[r.body.key]=r.body.zIndex}
 const dev=E.buildDeviceDoc({...basic,uuid:deviceUuid,title,symbolUuid,symbolName:id,footprintUuid,footprintName:id,attributes:{'Manufacturer Part':title}});
 return {symbolUuid,footprintUuid,deviceUuid,symbolDoc,footprint:fp,dev,attrs};
}
function exportProject(root,name,d){
 const folder=path.join(root,name);if(fs.existsSync(folder))throw Error('选用空白目录，保留已有工程');
 const p=E.Project.create(folder,name);
 const s=p.ensureSheetDocument('Wish','01 Circuit');
 const b=p.ensurePcbDocument('Board',{outline:E.rectPath(0,0,...d.size.map(mil))});
 const libs=new Map();
 for(const a of d.parts){
  if(libs.has(a.def.id))continue;
  const lib=buildLibrary(p,a.def);libs.set(a.def.id,lib);
  const docs=[lib.symbolDoc,lib.footprint.lines,lib.dev];
  E.insertDocsBeforeMain(s.file,docs);E.insertDocsBeforeMain(b.file,docs);
 }
 E.ensurePcbNets(b.file,[...new Set(d.parts.flatMap(a=>Object.values(a.net)).filter(Boolean))]);
 const sch=E.readLines(s.file),pcb=E.readLines(b.file);
 let st=E.maxTicketOfLines(sch)+1,bt=E.maxTicketOfLines(pcb)+1,z=E.nextMainZIndex(sch);
 for(let part of d.parts){
  const {ref,uid,def,xy,net}=part,[x,y]=part.at;
  const lib=libs.get(def.id),fp=lib.footprint;
  const common={uniqueId:uid,refdes:ref,symbolUuid:lib.symbolUuid,deviceUuid:lib.deviceUuid,deviceName:def.title,footprintUuid:lib.footprintUuid};
  const sym=E.schComponentBlock({...common,compId:oid('sch/'+ref),x,y,zIndex:z++,ticketBase:st});
  const top=Math.max(def.box[1],def.box[3]);
  sch.push(...change(sym.lines,(a,{type})=>{
   if(type!=='ATTR')return;
   if(['Name','Designator'].includes(a.key))Object.assign(a,{x,y:y+top+(a.key==='Name'?4:15),align:'CENTER_BOTTOM',fontSize:a.key==='Name'?6:8,valueVisible:true});
  }));st=sym.nextTicket+1;
  const f=E.pcbComponentBlock({...common,compId:oid('pcb/'+ref),x:mil(xy[0]),y:mil(xy[1]),angle:0,
   pads:fp.pads.map(q=>({...q,net:net[q.num]||''})),attrFootprint:fp.attrs.Footprint,attrDesignator:fp.attrs.Designator,
   zIndexFootprint:lib.attrs.Footprint,zIndexDesignator:lib.attrs.Designator,ticketBase:bt});
  pcb.push(...change(f.lines,(a,{type})=>{
   if(type==='ATTR'&&a.key==='Designator')a.valueVisible=false;
   if(type==='COMPONENT'){a.locked=!!part.lock;a.attrs['Channel ID']='$1I'+(d.parts.indexOf(part)+2)}
  }));bt=E.maxTicketOfLines(pcb)+1;
  for(const pin of def.pins){
   const n=net[pin.num];if(!n)continue;
   let startX=x+pin.x,startY=y+pin.y,endX=startX+(pin.rotation===180?1:-1)*(def.stub||60);
   const wire=E.wireBlock({segs:[{startX,startY,endX,endY:startY}],net:n,zIndex:z++,ticketBase:st});
   sch.push(...change(wire.lines,(v,{type})=>{
    if(type==='ATTR'&&v.key==='NET')Object.assign(v,{y:startY+1.1,fontSize:6.2,align:'CENTER_BOTTOM'});
   }));st=wire.nextTicket+1;
  }
 }
 for(let [x,y,value,fontSize] of d.notes)sch.push(E.schTextLine({x,y,value,fontSize,align:'LEFT_BOTTOM',zIndex:z++,ticketBase:st++}));
 for(let [netName,layerId,width,a,c]of d.tracks){
  pcb.push(E.pcbTrackLine({netName,layerId,width:mil(width),startX:mil(a[0]),startY:mil(a[1]),endX:mil(c[0]),endY:mil(c[1]),ticketBase:bt++}));
 }
 for(let [x,y,text,sz]of d.silk)pcb.push(E.pcbStringLine({x:mil(x),y:mil(y),text,layerId:3,fontSize:mil(sz),origin:4,ticketBase:bt++}));
 const bodyAt=E.lastDocHeadIndex(sch);
 if(!sch.slice(bodyAt).some(a=>E.parseRecord(a).type==='CANVAS')){
  sch.push(E.formatRecord({type:'CANVAS',ticket:st++,id:'CANVAS'},{originX:0,originY:0}));
 }
 E.writeLines(s.file,change(sch,(a,{type})=>{if(type==='TEXT'&&a.strikeout===undefined)a.strikeout=false}));
 E.writeLines(b.file,change(pcb,(a,{type})=>{
  if(type==='PRIMITIVE'&&a.display===undefined)a.display=true;
  if(type==='PREFERENCE'&&a.preferenceConfig===undefined)a.preferenceConfig='';
 }));p.save();
 return {sheet:s.sheet.uuid,pcb:b.pcb.uuid,project:name+'/'+name+'.eprj3',sheetFile:path.relative(root,s.file).split(path.sep).join('/'),pcbFile:path.relative(root,b.file).split(path.sep).join('/')};
}
module.exports={exportProject,rect};
