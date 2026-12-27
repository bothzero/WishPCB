'use strict';
// Local interactive reproduction. No account, network service or API key is required.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {run,readWish}=require('./cli');
const {plan}=require('./plan');
const samples=['两行两列，独立按键，按下接地，用 2.54 mm 单排排针。','增加一列，锁定原按键和排针的基准位置。','在副本中将 SW3 的 1 脚误接到 GND，检查能否拦截。'];
function studio(parent=path.join(__dirname,'..','out')){
 const nonce=crypto.randomBytes(18).toString('hex');
 const template=fs.readFileSync(path.join(__dirname,'studio.html'),'utf8');
 const state={cols:0,last:null,revision:0,bad:0,active:null};
 fs.mkdirSync(parent,{recursive:true});
 const dir=fs.mkdtempSync(path.join(parent,'session-'));
 const out=path.join('out',path.basename(dir));
 let count=0;
 const server=http.createServer((req,res)=>{
  function reply(status,result,mime='application/json; charset=utf-8'){
   res.writeHead(status,{'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
   res.end(typeof result==='string'?result:JSON.stringify(result));
  }
  const host='127.0.0.1:'+server.address().port;
  if(req.headers.host!==host)return reply(403,{error:'使用终端打印的本地地址'});
  const snapshot=()=>({samples,revision:state.revision,cols:state.cols,active:state.active,bad:state.bad,out});
  if(req.method==='GET'&&req.url==='/')return reply(200,template.replace('__TOKEN__',nonce),'text/html; charset=utf-8');
  if(req.method==='GET'&&req.url==='/state')return reply(200,snapshot());
  if(req.url!=='/run'||req.method!=='POST'||req.headers['x-wish']!==nonce||req.headers.origin!=='http://'+host)return reply(403,{error:'仅允许本机页面操作'});
  let request='';req.setEncoding('utf8');
  req.on('data',d=>{if(request.length<2048)request+=d});
  req.on('end',()=>{
   try{
    if(request.length>1024)throw Error('输入过长');
    const body=JSON.parse(request);
    if(body.reset===true){state.last=null;state.cols=0;state.revision=0;state.bad=0;state.active=null;return reply(200,snapshot())}
    const i=Math.min(2,state.revision);let intent;
    if(body.wish===samples[2]&&i===2)intent=require('../examples/03-fault.json');
    else intent=readWish(body.wish);
    if(body.step!==i||intent.action!==['create','extend','inject'][i]||(i===0&&intent.columns!==2))throw Error('演示需要按四键、扩一列、注入故障的顺序执行。已有结果保留。');
    const folder=String(++count).padStart(2,'0')+'-'+['new','extend','fault'][i],where=path.join(dir,folder);
    const report=run(intent,where,state.last);
    if(report.pass){
     state.revision++;state.cols=report.cols;state.last=where;
     const d=plan(report.cols);
     state.active={folder,pins:report.pins,tracks:report.tracks,placed:report.placed,size:report.sizeMm,delta:report.delta,gap:report.minGapMm,
      pads:d.parts.flatMap(c=>c.def.pads.map(([n,x,y,w])=>[c.ref,n,c.xy[0]+x,c.xy[1]+y,w,c.net[n]]))};
    }else state.bad++;
    return reply(200,{...snapshot(),result:{folder,pass:report.pass,errors:report.errors,delta:report.delta}});
   }catch(e){reply(400,{error:e.message})}
  });
 });
 return {server,dir};
}
if(require.main===module){
 const {server,dir}=studio();
 server.listen(0,'127.0.0.1',()=>{
  console.log('wish JLC · 打开 http://127.0.0.1:'+server.address().port);
  console.log('本地输出目录',dir);console.log('按 Ctrl+C 关闭');
 });
}
module.exports={studio};
