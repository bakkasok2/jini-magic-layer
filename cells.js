(()=>{
'use strict';
const {min,max,round,ceil,floor,abs}=Math;
function plan(c,cell){
 const {x,y,w,h}=cell,src=c.getContext('2d').getImageData(x,y,w,h).data;
 const gray=new Uint8Array(w*h),hist=new Uint32Array(256);
 for(let i=0;i<w*h;i++){const k=4*i;gray[i]=(77*src[k]+150*src[k+1]+29*src[k+2])>>8;hist[gray[i]]++}
 const base=hist.indexOf(max(...hist)),dark=base>128,ink=new Uint8Array(w*h),hits=new Uint32Array(h);
 let lo=w,hi=-1,top=h,bt=-1,n=0;
 for(let j=1;j<h-1;j++)for(let i=1;i<w-1;i++){
  const k=j*w+i;if((dark?base-gray[k]:gray[k]-base)<36)continue;
  ink[k]=1;hits[j]++;n++
 }
 if(n<6||n>w*h*.52)return null;
 const bands=[];
 for(let j=1;j<h-1;j++)if(hits[j]>=2&&hits[j]<w*.95){
  const a=j;while(j+1<h-1&&(hits[j+1]||hits[j+2]))j++;
  if(j-a<3)continue;
  let left=w,right=-1;
  for(let t=a;t<=j;t++)for(let i=1;i<w-1;i++)if(ink[t*w+i]){left=min(left,i);right=max(right,i)}
  if(right-left<1)continue;
  bands.push({x:x+left,y:y+a,w:right-left+1,h:j-a+1});
  lo=min(lo,left);hi=max(hi,right);top=min(top,a);bt=max(bt,j)
 }
 if(!bands.length)return null;
 let pos=0,best=-1;
 for(let j=top;j<=bt;j++)for(let i=lo;i<=hi;i++){
  const k=j*w+i;if(ink[k]&&abs(gray[k]-base)>best){best=abs(gray[k]-base);pos=k}
 }
 const color='#'+Array.from(src.slice(4*pos,4*pos+3),a=>a.toString(16).padStart(2,'0')).join('');
 return {cell,lo,hi,top,bt,bands,dark,base,color}
}
async function read(c,plans,rows,status){
 const out=[];let i=0;
 for(const p of plans){
  i++;if(!p)continue;
  const {cell,lo,hi,top,bt,bands,dark,base,color}=p,{x,y,w,h}=cell;
  status('표 칸 읽기 '+i+' / '+plans.length);
  const old=rows.filter(b=>b.x>=x-1&&b.x+b.w<=x+w+1&&b.y>=y-1&&b.y+b.h<=y+h+1);
  const candidates=[];
  function add(list){
   const lines=list.filter(r=>r.text.trim()).sort((a,b)=>a.y-b.y||a.x-b.x);
   if(!lines.length)return;
   const group=[];
   for(const r of lines){
    const prev=group.at(-1);
    if(prev&&abs(prev.y-r.y)<.45*max(prev.h,r.h)){prev.text+=' '+r.text;prev.w=max(prev.w,r.x+r.w-prev.x)}
    else group.push({...r})
   }
   const text=group.map(r=>r.text).join('\n').trim();
   const conf=round(lines.reduce((a,b)=>a+b.confidence,0)/lines.length);
   const score=conf-abs(group.length-bands.length)*23-(/[가-힣][A-Za-z]{2}/.test(text)?15:0);
   candidates.push({text,confidence:conf,score})
  }
  add(old);
  const W=hi-lo+1,H=bt-top+1;
  let attempts=0;
  for(let pass=0;pass<2;pass++){
   if(pass&&candidates.some(v=>v.score>=82))break;
   attempts++;
   const scale=min(pass?6:4,1600/W,650/H,(pass?52:38)*bands.length/H);
   const crop=Engine.make(ceil(W*scale)+40,ceil(H*scale)+36),g=crop.getContext('2d');
   g.fillStyle='#fff';g.fillRect(0,0,crop.width,crop.height);
   g.filter=(dark?'':'invert(1) ')+'grayscale(1) contrast('+(pass?210:135)+'%)';
   g.drawImage(c,x+lo,y+top,W,H,20,18,W*scale,H*scale);
   try{add(await JiniOCR.read(crop,bands.length===1?(pass?8:7):6))}catch(e){if(pass&&!candidates.length)throw e}
  }
  const pick=candidates.sort((a,b)=>b.score-a.score)[0];
  out.push({cell,text:pick?.text||'',confidence:pick?.confidence||0,lines:bands,attempts,color,base})
 }
 return out
}
function layer(r){
 const {cell,text,lines,color}=r;
 const x=min(...lines.map(b=>b.x)),y=lines[0].y,w=max(...lines.map(b=>b.x+b.w))-x,h=lines.at(-1).y+lines.at(-1).h-y;
 const parts=text.split('\n'),step=h/parts.length,canvas=Engine.make(w*2,h*2),ctx=canvas.getContext('2d');
 let size=step*.94;
 for(const [i,t] of parts.entries()){
  const a=Precise.textLayer({text:t,x:0,y:0,w,h:step,size:step*.96,color,weight:550});
  size=min(size,a.format.size);ctx.drawImage(a.canvas,0,i*step*2,w*2,step*2)
 }
 return {type:'text',x,y,w,h,text,canvas,name:'표 '+(cell.table+1)+' · '+(cell.row+1)+'행 '+(cell.col+1)+'열 · '+text.slice(0,35),cell,confidence:r.confidence,needsReview:r.confidence<84,format:{color,size,weight:550,family:'JiniSans',align:'center',lineHeight:step,baseW:w,baseH:h}}
}
function clear(bg,c,results){
 const ctx=bg.getContext('2d'),orig=c.getContext('2d');
 for(const r of results){
  const {x,y,w,h}=r.cell;
  const im=orig.getImageData(x,y,w,h),mask=new Uint8Array(w*h);
  if(r.text)for(const b of r.lines)for(let j=max(0,b.y-y-2);j<min(h,b.y-y+b.h+2);j++)for(let i=max(0,b.x-x-3);i<min(w,b.x-x+b.w+3);i++){
   const k=j*w+i,d=k*4,v=(77*im.data[d]+150*im.data[d+1]+29*im.data[d+2])>>8;
   if(abs(v-r.base)>14)mask[k]=1
  }
  if(r.text)im.data.set(PixelOps.heal(im.data,PixelOps.expand(mask,w,h,1),w,h));
  ctx.putImageData(im,x,y)
 }
}
window.JiniCells={plan,read,layer,clear};
})();