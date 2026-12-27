'use strict';
const {strict:a}=require('node:assert');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {run,readWish,validate,manifest}=require('../wishpcb/cli');
const {clearance}=require('../wishpcb/check');
const [newOp,extOp,badOp]=['01-new','02-add','03-fault'].map(s=>require('../examples/'+s+'.json'));
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'WishPCB-'));
const to=n=>path.join(scratch,n);
try{
 a.deepEqual(readWish('两行两列独立按键，按下接地，排针 2.54 mm'),newOp);
 a.deepEqual(readWish('增加一列，保留四个键和排针基准位置'),extOp);
 for(let x of ['给我画个板','四行四列','2行2列矩阵按键接地，2.54排针'])a.throws(()=>readWish(x));
 a.deepEqual(readWish('两行两列，独立按键，按下接地，用 2.54 mm 单排排针。'),newOp);
 a.deepEqual(readWish('增加一列，锁定原按键和排针的基准位置。'),extOp);
 a.deepEqual(readWish('两行三列按键接地，2.54 毫米插针'),{...newOp,columns:3});
 for(const extra of ['并且四行四列','改成九个','但不要接地','按键间距 11 mm','改接 3.3 V','2.54 改成 1.27','再加一列','额外加灯']){
  a.throws(()=>readWish('两行两列独立按键，按下接地，排针 2.54 mm，'+extra));
  a.throws(()=>readWish('增加一列，锁定原按键和排针的基准位置，'+extra));
 }
 for(let v of [{...newOp,rows:1},{...newOp,columns:4},{...extOp,locked:false},{...badOp,pin:'2'},{...newOp,run:'test'}])a.throws(()=>validate(v));
 const p=run(newOp,to('01'));a.equal(p.pass,true);a.equal(p.pins.length,21);a.equal(p.tracks.length,26);
 a.throws(()=>run(newOp,to('01')));a.throws(()=>run(extOp,to('none')));
 const q=run(extOp,to('02'),to('01'));a.equal(q.pass,true);a.equal(q.pins.length,31);
 a.equal(q.delta.unchanged,true);a.equal(q.delta.preservedTracks,26);
 a.deepEqual(q.delta.newParts,['SW5','SW6']);a.deepEqual(q.delta.affected.sort(),['GND','K5','K6']);
 const x=run(badOp,to('03'),to('02'));a.equal(x.pass,false);
 a.deepEqual(x.errors[0],{rule:'pin-net',ref:'SW3',pin:'1',expected:'K3',sch:'K3',pcb:'GND'});
 a.deepEqual(fs.readdirSync(to('03')),['blocked.json']);a.deepEqual(manifest(to('02')).files,q.files);
 a.throws(()=>run(extOp,to('04'),to('02')));
 const fake={...q,paths:{...q.paths,pcbFile:'../escape'}};
 fs.writeFileSync(to('02/review.json'),JSON.stringify(fake));
 a.throws(()=>run(badOp,to('rejected'),to('02')),/路径异常/);
 a.deepEqual(fs.readdirSync(scratch).sort(),['01','02','03']);
 const line=(n,l,a,b)=>({n,l,a,b,r:.14,key:n});
 const c1=line('A',1,[1,1],[3,3]),c2=line('B',1,[3,1],[1,3]);
 a.equal(clearance([c1,c2]).errors[0].rule,'clearance');
 a.deepEqual(clearance([c1,{...c2,l:2}]).errors,[]);
 fs.appendFileSync(path.join(to('01'),p.paths.pcbFile),'\n');
 a.throws(()=>run(extOp,to('05'),to('01')),/另行编辑/);
 console.log('PASS 01  4 keys / 21 pins / 26 tracks');
 console.log('PASS 02  6 keys / 31 pins / 26 tracks preserved / no lock drift');
 console.log('PASS 03  SW3.1 K3 vs GND rejected / last good revision unchanged');
 console.log('PASS unsupported intents, modified input, overwrite, layer separation and trace crossing');
}finally{fs.rmSync(scratch,{recursive:true,force:true})}

