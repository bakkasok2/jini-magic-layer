/* 전체 화면의 옅은 획을 먼저 모으고 이미 처리한 칸과 문장은 제외한다. */
(()=>{
'use strict';
const {min,max,ceil,floor,round,abs}=Math;
const overlap=(a,b)=>max(0,min(a.x+a.w,b.x+b.w)-max(a.x,b.x))*max(0,min(a.y+a.h,b.y+b.h)-max(a.y,b.y));
function plan(c){
 const W=c.width,H=c.height,src=c.getContext('2d').getImageData(0,0,W,H).data;
 const {mask,lines}=PixelOps.glyphs(src,W,H,145,null);
 const regions=lines.map(l=>({x:W,y:H,r:0,b:0,n:0,invert:l.c===2}));
 for(let j=0;j<mask.length;j++){
  const a=regions[mask[j]-1];if(!a)continue;
  const x=j%W,y=floor(j/W);
  a.x=min(a.x,x);a.y=min(a.y,y);a.r=max(a.r,x+1);a.b=max(a.b,y+1);a.n++
 }
 return regions.filter(a=>{
  a.w=a.r-a.x;a.h=a.b-a.y;
  if(a.h<6||a.h>H*.14||a.w<max(20,a.h*2)||a.n<.075*a.w*a.h||a.n>.61*a.w*a.h)return false;
  // 비슷한 높이의 연속된 글자만 선택해 사진 무늬를 억제한다.
  let strokes=0,blank=0,active=0,last=false;
  for(let x=a.x;x<a.r;x++){
   let n=0;for(let y=a.y;y<a.b;y++)if(mask[y*W+x])n++;
   if(n===0)blank++;
   if(n>=a.h*.45){active++;if(!last)strokes++;last=true}else last=false
  }
  return strokes>=3&&blank<a.w*.56&&active>=a.w*.08
 }).sort((a,b)=>b.w/b.h-a.w/a.h)
}
async function read(c,plan,excluded,status=()=>{}){
 const rows=[],pending=[],todo=[];
 for(const a of plan){
  let spans=[[a.x,a.x+a.w]];
  for(const b of excluded){
   if(!b||!overlap(a,b)||min(a.y+a.h,b.y+b.h)-max(a.y,b.y)<min(a.h,b.h)*.28)continue;
   spans=spans.flatMap(([l,r])=>[[l,min(r,floor(b.x)-1)],[max(l,ceil(b.x+b.w)+1),r]].filter(([l,r])=>r-l>max(12,a.h*1.25)));
   if(!spans.length)break
  }
  for(const [x,r] of spans)todo.push({x,y:a.y,w:r-x,h:a.h,invert:a.invert})
 }
 for(const [i,b] of todo.slice(0,24).entries()){
  const {x,y,w,h,invert}=b;
  if(i>=10){pending.push({x,y,w,h});continue}
  status('누락 후보 확대 검사 '+(i+1)+' / '+min(todo.length,10));
  const k=min(5,48/h,1700/w),W=round(w*k),H=round(h*k),sub=Engine.make(W+44,H+36),q=sub.getContext('2d');
  q.fillStyle='white';q.fillRect(0,0,sub.width,sub.height);
  q.filter=(invert?'invert(1) ':'')+'grayscale(1) contrast(170%)';
  q.drawImage(c,x,y,w,h,22,18,W,H);
  let found=[];
  try{found=await JiniOCR.read(sub,7)}catch{pending.push({x,y,w,h});continue}
  let accepted=false;
  for(const r of found){
   const text=r.text.trim(),n=(text.match(/[가-힣a-zA-Z0-9]/g)||[]).length;
   if(r.confidence<76||n<2||n<text.replace(/\s/g,'').length*.72||r.h<H*.42||r.w<H*.6||r.w>H*(n+2)*1.65||r.w<H*n*.23)continue;
   if(!/[가-힣]/.test(text)&&r.confidence<89)continue;
   const a={x:x+max(0,floor((r.x-22)*w/W)),y:y+max(0,floor((r.y-18)*h/H)),w:ceil(r.w*w/W),h:ceil(r.h*h/H),text,confidence:r.confidence,recovered:true};
   a.w=min(a.w,x+w-a.x);a.h=min(a.h,y+h-a.y);
   if(a.w<4||a.h<4||[...excluded,...rows].some(t=>t&&overlap(a,t)>.12*min(a.w*a.h,t.w*t.h)))continue;
   rows.push(a);accepted=true
  }
  if(!accepted)pending.push({x,y,w,h})
 }
 return {rows,pending}
}
window.JiniRescan=Object.freeze({plan,read});
})();
