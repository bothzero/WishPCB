'use strict';
const {rect}=require('./eda');
const pin=(n,x,y,right=false,name='')=>({num:String(n),x,y,length:10,rotation:right?180:0,name:name||String(n)});
const poly=(...pts)=>({type:'POLY',body:{points:pts.map(([x,y])=>({x,y})),closed:false,strokeColor:null,strokeStyle:'SOLID',fillColor:null,strokeWidth:1,fillStyle:'NONE'}});
const key={id:'WP_B3F_PTH',title:'B3F-1000',designator:'SW',box:[-20,15,20,-15],
 pins:[pin(1,-30,10),pin(2,-30,-10),pin(3,30,10,true),pin(4,30,-10,true)],
 graphics:[poly([-20,10],[-17,10],[-17,-10],[-20,-10]),poly([20,10],[17,10],[17,-10],[20,-10]),poly([-17,0],[-10,0],[9,8]),poly([10,0],[17,0])],
 body:[-3,-3,6,6],silk:[[-2.05,3.1,'L',2.05,3.1],[-2.05,-3.1,'L',2.05,-3.1]],
 pads:[[1,3.25,-2.25],[2,-3.25,-2.25],[3,3.25,2.25],[4,-3.25,2.25]].map(a=>[...a,1.95,1.95,1.1])};
function header(n){
 const pins=[],pads=[],y=(n-1)*10;
 for(let i=0;i<n;i++){
  pins.push(pin(i+1,-30,y-i*20,false,String(i+1)));pads.push([i+1,i*2.54,0,1.8,1.8,1.02]);
 }
 return {id:'WP_J_1x0'+n,title:'PinHeader-1x'+n+'-2.54',designator:'J',pins,pads,body:[-1.27,-1.27,n*2.54,2.54],box:[-19,y+8,19,-y-8],graphics:[rect(-19,y+8,19,-y-8),...pins.map(p=>rect(-9,p.y+3,-3,p.y-3))]};
}
const F=1,B=2;
function plan(cols){
 if(![2,3].includes(cols))throw Error('仅支持已验证的两行两列和两行三列');
 const parts=[],tracks=[],silk=[],size=[cols*12,31.5];
 function chain(net,l,...pts){for(let i=1;i<pts.length;i++){
  const p=pts[i-1].map(v=>+v.toFixed(4)),q=pts[i].map(v=>+v.toFixed(4));
  if(p[0]!==q[0]||p[1]!==q[1])tracks.push([net,l,l===F?.254:.32,p,q]);
 }}
 const net={1:'GND'},hx=5.4,hy=2.54;
 const notes=[[80,-737,'WISHPCB   /   0'+(cols*2)+'     ·     独立按键输入板',16],
 [80,-694,'外接控制器启用上拉。按下接地，每键独立输入。J1 第 1 脚为地。',9],
 [80,-625,'01    按键   /   上排奇数，下排偶数',10],[845,-625,'02    连接控制器',10],
 [80,-202,'03    装配与测试',10],[80,-175,'B3F-1000 顶视图中，1 与 2 常通，3 与 4 常通。未按时两组应断开，按下时两组导通。',8],
 [80,-151,'主键间距 12 mm。接入前先核对两端引脚。',8]];
 for(let j=0;j<cols;j++){
  let x=6+12*j;
  for(let row=0;row<2;row++){
   const i=2*j+row+1,n='K'+i,y=row?14:26,dx=x-3.25,dy=y-2.25;net[i+1]=n;
   parts.push({ref:'SW'+i,uid:'gge'+i,def:key,xy:[x,y],at:[180+220*j,row?-310:-500],net:{1:n,2:n,3:'GND',4:'GND'},lock:true});
   chain(n,F,[dx,dy],[x+3.25,dy]);
   const lane=row?(j===0?8:dx):1.25+12*j,hpin=hx+2.54*i;
   const at=row?[lane,dy]:[dx,dy];
   chain(n,F,at,[lane,dy],[lane,10.85],[hpin,10.85-Math.abs(hpin-lane)],[hpin,hy]);
   chain('GND',B,[dx,y+2.25],[x+3.25,y+2.25]);
   if(j>0)chain('GND',B,[x-12+3.25,y+2.25],[dx,y+2.25]);
   silk.push([x,y-4.45,n,1.1]);
  }
 }
 chain('GND',B,[hx,hy],[hx,16.25],[hx,28.25]);
 parts.push({ref:'J1',uid:'gge100',def:header(1+2*cols),xy:[hx,hy],at:[950,-410],net,lock:true});
 silk.push([hx-2.4,hy,'G',.95],[size[0]/2,19.25,'WISH  /  0'+(cols*2),1]);
 for(let i=1;i<=cols*2;i++)silk.push([hx+2.54*i,4.9,''+i,.82]);
 return {size,cols,parts,tracks,notes,silk};
}
module.exports={plan};
