'use strict';
// Independent readback for this generator's unrotated through-hole keyboard grammar.
// Physical connectivity is determined by intersections, not by matching net names.
const E=require('../third_party/eprj3/eprj3');
const path=require('node:path'),fs=require('node:fs');
const mm=n=>+(n*.0254).toFixed(5),at=(x,y)=>[mm(x),mm(y)];
function records(file){const a=E.readLines(file);return a.slice(E.lastDocHeadIndex(a)+1).map(E.parseRecord).filter(r=>r&&r.body)}
const dot=(p,q)=>p[0]*q[0]+p[1]*q[1],sub=(p,q)=>[p[0]-q[0],p[1]-q[1]];
function dist(p,a,b){const v=sub(b,a),w=sub(p,a),t=Math.min(1,Math.max(0,dot(w,v)/(dot(v,v)||1)));return Math.hypot(w[0]-v[0]*t,w[1]-v[1]*t)}
function side(a,b,c){return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])}
function separation(p,q){
 const {a,b}=p,{a:c,b:d}=q;
 if(side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0)return 0;
 return Math.min(dist(a,c,d),dist(b,c,d),dist(c,a,b),dist(d,a,b));
}
function clearance(graph){
 const errors=[],parent=graph.map((_,i)=>i);
 const find=i=>parent[i]===i?i:(parent[i]=find(parent[i]));
 let gap=Infinity;const groups=new Map();
 graph.forEach((p,i)=>{
  for(let j=0;j<i;j++){
   const q=graph[j];if(p.l&&q.l&&p.l!==q.l)continue;
   const delta=separation(p,q)-p.r-q.r;
   if(p.n!==q.n){
    gap=Math.min(gap,delta);
    if(delta<.19999)errors.push({rule:'clearance',a:p.key,b:q.key,gapMm:+delta.toFixed(4)});
   }else if(delta<=.00001)parent[find(i)]=find(j);
  }
 });
 graph.forEach((p,i)=>{if(!groups.has(p.n))groups.set(p.n,new Set());groups.get(p.n).add(find(i))});
 for(const [net,roots]of groups)if(roots.size!==1)errors.push({rule:'open',net,islands:roots.size});
 return {errors,minGapMm:+gap.toFixed(4)};
}
function audit(root,paths,d){
 const a=records(path.join(root,paths.sheetFile)),p=records(path.join(root,paths.pcbFile));
 const of=(rs,type)=>rs.filter(r=>r.type===type);
 const labels=rs=>new Map(of(rs,'ATTR').filter(r=>r.body.key==='Designator').map(r=>[r.body.value,r.body.parentId]));
 const si=labels(a),pi=labels(p),nets=new Map(of(a,'ATTR').filter(r=>r.body.key==='NET').map(r=>[r.body.parentId,r.body.value]));
 const sn=of(a,'LINE'),pn=of(p,'PAD_NET').map(r=>[JSON.parse(r.id),r.body.padNet]);
 const errors=[],pins=[],graph=[],placed={};
 const tracks=of(p,'LINE').map(({body:t})=>[t.netName,t.layerId,mm(t.width),at(t.startX,t.startY),at(t.endX,t.endY)]);
 for(const c of d.parts){
  const r=c.ref,sc=a.find(v=>v.type==='COMPONENT'&&v.id===si.get(r))?.body,pc=p.find(v=>v.type==='COMPONENT'&&v.id===pi.get(r))?.body;
  if(!pc||!sc){errors.push({rule:'missing',r});continue}
  placed[r]=[...at(pc.x,pc.y),pc.angle,pc.locked,pc.attrs['Unique ID']];
  if(JSON.stringify(placed[r])!==JSON.stringify([...c.xy,0,!!c.lock,c.uid]))errors.push({rule:'position',r});
  for(let {num,x,y}of c.def.pins){
   const w=sn.filter(({body:t})=>(t.startX===sc.x+x&&t.startY===sc.y+y)||(t.endX===sc.x+x&&t.endY===sc.y+y));
   let sch=w.length===1?nets.get(w[0].body.lineGroup):null;
   let rows=pn.filter(([id])=>id[1]===pi.get(r)&&id[2]===num);
   const pcb=rows.length===1?rows[0][1]:null,expected=c.net[num];
   if(sch!==pcb||sch!==expected)errors.push({rule:'pin-net',ref:r,pin:num,expected,sch,pcb});
   pins.push([r,num,sch,pcb]);
   const pad=c.def.pads.find(t=>String(t[0])===num),point=[mm(pc.x)+pad[1],mm(pc.y)+pad[2]];
   graph.push({n:pcb,l:0,a:point,b:point,r:pad[3]/2,key:r+'.'+num});
  }
 }
 tracks.forEach(([n,l,w,a,b],i)=>graph.push({n,l,a,b,r:w/2,key:n+'#'+i}));
 const copper=clearance(graph);errors.push(...copper.errors);
 if(pn.length!==pins.length||of(p,'COMPONENT').length!==d.parts.length)errors.push({rule:'inventory'});
 if(JSON.stringify(tracks)!==JSON.stringify(d.tracks))errors.push({rule:'path-drift'});
 return {pass:!errors.length,placed,pins,tracks,errors,minGapMm:copper.minGapMm};
}
function compare(a,b){
 const changed=Object.keys(a.placed).filter(r=>JSON.stringify(a.placed[r])!==JSON.stringify(b.placed[r]));
 const newParts=Object.keys(b.placed).filter(r=>!a.placed[r]);
 const paths=new Set(b.tracks.map(t=>JSON.stringify(t)));
 const lost=a.tracks.filter(t=>!paths.has(JSON.stringify(t)));
 const oldPins=a.pins.filter(([ref,num,net])=>!b.pins.some(t=>t[0]===ref&&t[1]===num&&t[2]===net&&t[3]===net));
 return {unchanged:!changed.length&&!lost.length&&!oldPins.length,changed,lost,oldPins,newParts,preservedTracks:a.tracks.length-lost.length,
  affected:[...new Set(b.tracks.filter(t=>!a.tracks.some(q=>JSON.stringify(q)===JSON.stringify(t))).map(t=>t[0]))]};
}
function inject(file){
 const p=E.readLines(file),id=records(file).find(t=>t.type==='ATTR'&&t.body.key==='Designator'&&t.body.value==='SW3').body.parentId;
 let count=0;
 E.writeLines(file,p.map(line=>{const r=E.parseRecord(line);if(r.type!=='PAD_NET')return line;
  const k=JSON.parse(r.id);if(k[1]!==id||k[2]!=='1')return line;
  count++;return E.formatRecord(r.head,{...r.body,padNet:'GND'})}));
 if(count!==1)throw Error('未找到唯一目标焊盘');
}
module.exports={audit,compare,inject,clearance};
