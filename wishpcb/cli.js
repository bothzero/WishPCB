#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {plan}=require('./plan'),{exportProject}=require('./eda'),{audit,compare,inject}=require('./check');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const json=(file,obj)=>fs.writeFileSync(file,JSON.stringify(obj,null,2)+'\n');
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function files(folder,root=folder){
 return fs.readdirSync(folder,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name)).flatMap(d=>{
  const f=path.join(folder,d.name);
  if(d.isSymbolicLink())throw Error('不接受符号链接');
  return d.isDirectory()?files(f,root):[path.relative(root,f).split(path.sep).join('/')];
 });
}
const checksums=dir=>Object.fromEntries(files(dir).map(f=>[f,sha(path.join(dir,f))]));
function readWish(t){
 if(typeof t!=='string'||!t.trim()||t.length>260)throw Error('请给出明确的按键板约束');
 // Accept the complete request or reject it. A matching prefix may hide a conflicting constraint.
 const q=t.trim().replace(/[，,、\s]/g,'').replace(/[。.]$/,'')
  .replace(/两|二/g,'2').replace(/三/g,'3').replace(/一/g,'1').replace(/四/g,'4').replace(/六/g,'6');
 if(/^(?:增加1列|加1列|扩到6键)(?:锁定|保留)(?:原|4个|原有|既有)(?:按键|键)(?:和|与)(?:排针|插针)的?(?:基准位置|位置)$/.test(q))
  return {action:'extend',additionalColumns:1,locked:true};
 const found=q.match(/^2行([23])列(?:独立)?按键(?:按下)?接地(?:用|使用)?(?:2\.54(?:mm|毫米)?(?:单排)?(?:排针|插针)|(?:单排)?(?:排针|插针)2\.54(?:mm|毫米)?)$/i);
 if(found)
  return {action:'create',rows:2,columns:+found[1],pitchMm:12,connectorPitchMm:2.54,activeLow:true};
 throw Error('没有识别到受支持的结构。请由宿主生成 JSON 或参考 examples。');
}
function validate(action){
 if(!action||typeof action!=='object'||Array.isArray(action))throw Error('需要意图 JSON');
 const cases=[
  ...[2,3].map(columns=>({action:'create',rows:2,columns,pitchMm:12,connectorPitchMm:2.54,activeLow:true})),
  {action:'extend',additionalColumns:1,locked:true},
  {action:'inject',ref:'SW3',pin:'1',net:'GND'}
 ];
 if(!cases.some(q=>Object.keys(q).length===Object.keys(action).length&&Object.entries(q).every(([k,v])=>action[k]===v)))throw Error('意图不是受支持的组合，拒绝猜测参数');
 return action;
}
function manifest(base){
 const before=read(path.join(base,'review.json'));
 if(!before.pass||before.version!==1||![2,3].includes(before.cols))throw Error('上次没有通过验收');
 const project=path.join(base,'WishKeys');
 const now=checksums(project);
 if(JSON.stringify(now)!==JSON.stringify(before.files))throw Error('输入工程已被另行编辑，本版本不合并人工改动，已停止');
 return before;
}
function bom(root,d){
 const list=['位号,物料,数量,封装,备注',
 d.parts.filter(v=>v.ref.startsWith('SW')).map(t=>t.ref).join(' ') +',OMRON B3F-1000,'+d.cols*2+',通孔 6.5×4.5 mm,顶视图按下接地',
 'J1,2.54 mm 1x'+(2*d.cols+1)+',1,直插排针,核对方针和成品孔径'];
 fs.writeFileSync(path.join(root,'BOM.csv'),'\ufeff'+list.join('\r\n')+'\r\n');
}
function run(cmd,output,base){
 const intent=validate(cmd),out=path.resolve(output);
 if(fs.existsSync(out))throw Error('目标已存在，拒绝覆盖');
 if(base&&path.relative(path.resolve(base),out).split(path.sep)[0]!=='..')throw Error('输出目录必须独立于源目录');
 let parent=null,cols=intent.columns;
 if(intent.action!=='create'){
  if(!base)throw Error('此操作需要上一版工程目录');
  parent=manifest(base);cols=parent.cols;
  if(intent.action==='extend'){if(cols!==2)throw Error('只能在四键工程上扩一列');cols++}
 }
 const d=plan(cols);
 fs.mkdirSync(path.dirname(out),{recursive:true});
 const stage=fs.mkdtempSync(path.join(path.dirname(out),'.wp-'));
 let promoted=false;
 try{
 let paths;
 if(intent.action==='inject'){
  fs.cpSync(path.join(base,'WishKeys'),path.join(stage,'WishKeys'),{recursive:true});
  paths=parent.paths;
  if(paths.pcbFile!=='WishKeys/pcb/Board.epcb2'||paths.sheetFile!=='WishKeys/sch/Wish/01 Circuit.esch2')throw Error('工程路径异常');
  inject(path.join(stage,paths.pcbFile));
 }else paths=exportProject(stage,'WishKeys',d);
 const review=audit(stage,paths,d);
 const delta=parent?compare(parent,review):null;
 if(delta&&!delta.unchanged)review.pass=false;
 if(parent&&JSON.stringify(manifest(base).files)!==JSON.stringify(parent.files))throw Error('生成期间基线发生变化');
 const report={version:1,intent,cols,sizeMm:d.size,paths,...review,delta,files:checksums(path.join(stage,'WishKeys'))};
 if(parent)report.parentDigest=sha(path.join(base,'review.json'));
 if(!review.pass){
  fs.mkdirSync(out);json(path.join(out,'blocked.json'),report);
  return report;
 }
 if(intent.action==='inject')throw Error('故障未检出，禁止发布');
 json(path.join(stage,'review.json'),report);bom(stage,d);
 fs.writeFileSync(path.join(stage,'pins.csv'),'\ufeffRef,Pin,Schematic,PCB\r\n'+review.pins.map(row=>row.join(',')).join('\r\n')+'\r\n');
 fs.renameSync(stage,out);promoted=true;return report;
 }finally{
  // Only this run’s private staging folder can be removed, never the input/mounted project.
  if(!promoted)fs.rmSync(stage,{recursive:true,force:true});
 }
}
if(require.main===module){
 try{
  const [input,out,base]=process.argv.slice(2);
  if(!input||!out)throw Error('用法 node wishpcb/cli.js <意图.json 或中文愿望> <新目录> [已通过的上版目录]');
  const op=input.endsWith('.json')?read(input):readWish(input),result=run(op,out,base);
  console.log(JSON.stringify({pass:result.pass,sizeMm:result.sizeMm,pins:result.pins.length,minGapMm:result.minGapMm,errors:result.errors,delta:result.delta},null,2));
  if(!result.pass)process.exitCode=2;
 }catch(e){console.error(e.message);process.exitCode=1}
}
module.exports={run,readWish,validate,manifest};
