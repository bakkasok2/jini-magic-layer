(() => {
'use strict';
async function retry(job,reset){
 try{return await job()}catch(e){await reset(e);return job()}
}
async function process(s,ref,{status,ocr,finishOCR,readImages,match,summary}){
 const trace=s.trace=[],done=new Set(),counts={};
 let route,rows=[],layers=s.layers;
 const reset=async()=>{await JiniOCR.stop();trace.push('재시도');status('인식 엔진 재시작')};
 const nodes=[
 ['입력',[],()=>{
   const paired=ref&&!ref.flat&&ref.layers.length>1&&ref.layers.some(l=>l.type==='text'&&l.text||l.type==='panel');
   route=paired?'ref':s.flat?'flat':ocr&&layers.some(l=>l.type==='text'&&!l.text)?'mixed':'native'
 }],
 ['원본 보존',['입력'],()=>route==='native'],
 ['참고본 정렬',['입력'],()=>{
   if(route!=='ref')return false;
   const rx=s.w/ref.w,ry=s.h/ref.h;
   layers=ref.layers.map(l=>({...l,x:l.x*rx,y:l.y*ry,w:l.w*rx,h:l.h*ry}))
 }],
 ['전체 인식',['입력'],async()=>{
   if(route!=='flat'||!ocr)return false;
   rows=await retry(()=>JiniOCR.recognize(s.original,status),reset);
   if(!rows.length){
    status('대비 보정 후 재검사');trace.push('대비 보정');
    const c=Engine.make(s.w,s.h),q=c.getContext('2d');
    q.filter='grayscale(1) contrast(175%)';q.drawImage(s.original,0,0);
    rows=await JiniOCR.recognize(c,status)
   }
 }],
 ['이미지 글자 인식',['입력'],async()=>{
   if(route!=='mixed')return false;
   layers=await retry(()=>readImages(s,status),reset)
 }],
 ['글자 제거와 윤곽 분리',['전체 인식'],async()=>{
   if(route!=='flat')return false;
   status('글자를 지운 뒤 배경·개체 분리 중');
   layers=ocr&&rows.length?await finishOCR(s,rows,status):await Precise.split(s,rows);
   if(ref&&!ref.flat&&ref.layers.length>1&&!rows.length&&!layers.some(l=>l.type==='panel'))layers=match(s,ref);
   if(!layers.length)throw Error('분리할 수 있는 영역이 없습니다.')
 }],
 ['조립',['원본 보존','참고본 정렬','이미지 글자 인식','글자 제거와 윤곽 분리'],()=>{
   if(layers.some(l=>!Number.isFinite(l.w+l.h+l.x+l.y)))throw Error('개체 위치를 확인해 주세요.')
 }],
 ...['background','object','text','panel'].map(type=>[type,['조립'],()=>{counts[type]=layers.filter(l=>l.type===type).length}]),
 ['기록',['background','object','text','panel'],()=>{
   s.layers=layers;s.counts=counts;
   s.ocr=route==='mixed'||route==='flat'&&ocr;
   s.method=route==='ref'?'참고본 글상자·개체':route==='native'?'원본 개체':summary(s);
   s.estimated=route==='flat'
 }]
 ];
 while(done.size<nodes.length){
  const ready=nodes.filter(([name,deps])=>!done.has(name)&&deps.every(x=>done.has(x)));
  if(!ready.length)throw Error('분리 단계의 순서가 잘못되었습니다.');
  for(const [name,,run] of ready){
   if(await run()!==false)trace.push(name);
   done.add(name)
  }
 }
}
async function inspect(slides,render,progress){
 try{
  for(const [i,s] of slides.entries()){
   const found=[];
   for(const [mode,label] of [['bg','배경'],['objects','개체']]){
    if(!s.layers.some(l=>mode==='bg'?l.type==='background':['object','panel'].includes(l.type)))continue;
    progress((i+1)+' / '+slides.length+'장 · '+label+' 잔여 글자 확인 중',(i+(mode==='bg'?0:.5))/slides.length);
    try{
     const c=render(s,mode,'#fff');
     const rows=await retry(()=>JiniOCR.read(c,11),()=>JiniOCR.stop());
     for(const r of rows)if(r.confidence>=65&&r.text.replace(/[^가-힣0-9a-zA-Z]/g,'').length>=2)found.push({...r,label,mode})
    }catch{found.push({label,text:'인식 실패'})}
   }
   s.scan=found
  }
 }finally{await JiniOCR.stop()}
}
async function verify(blob,slides){
 const z=await JSZip.loadAsync(blob,{checkCRC32:true});
 const xml=async path=>{
  const doc=new DOMParser().parseFromString(await z.file(path).async('string'),'application/xml');
  if(doc.querySelector('parsererror'))throw Error('저장된 XML 읽기 실패');
  return doc
 };
 const all=(d,n)=>Array.from(d.getElementsByTagNameNS('*',n));
 if(all(await xml('ppt/presentation.xml'),'sldId').length!==slides.length)throw Error('저장된 슬라이드 수가 다릅니다.');
 for(const [i,s] of slides.entries()){
  const name='slide'+(i+1)+'.xml', doc=await xml('ppt/slides/'+name);
  const refs=await xml('ppt/slides/_rels/'+name+'.rels');
  const live=s.layers.filter(l=>!l.hidden);
  const shapes=Array.from(all(doc,'spTree')[0].children).filter(n=>['sp','pic'].includes(n.localName));
  function fail(){throw Error((i+1)+'장 저장 검증 실패 · 글상자와 그림을 확인해 주세요.')}
  if(shapes.length!==live.length)fail();
  for(const [k,l] of live.entries()){
   const shape=shapes[k],text=l.type==='text'&&l.text?.trim();
   if((!!text||l.type==='panel')!==(shape.localName==='sp'))fail();
   const norm=x=>x.replace(/[\u0000-\u001f]/g,'');
   if(text&&norm(all(shape,'t').map(t=>t.textContent).join(''))!==norm(l.text))fail();
   if(shape.localName==='pic'){
    const id=all(shape,'blip')[0].getAttribute('r:embed');
    const target=all(refs,'Relationship').find(r=>r.getAttribute('Id')===id)?.getAttribute('Target');
    if(!target||!z.file(target.replace(/^\.\.\//,'ppt/'))?._data?.uncompressedSize)fail()
   }
  }
 }
 return blob
}
async function write(slides,progress){
 return retry(async()=>verify(await Office.write(slides,progress),slides),()=>progress(0,slides.length))
}
window.LayerGraph={process,inspect,write,verify};
})();