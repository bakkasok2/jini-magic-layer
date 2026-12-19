(()=>{
'use strict';
const $=id=>document.getElementById(id),{compose,make,error,auto,match}=Engine,board=$('board'),g=board.getContext('2d');
const icons={upload:'M12 16V3M6 9l6-6 6 6M4 14v6h16v-6',help:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 17h.01',lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2',shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 11l3 3 5-5',plus:'M5 12h14M12 5v14',play:'M7 4l12 8-12 8Z',folder:'M3 6h7l2 2h9v12H3z',image:'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M15 8h1',download:'M12 3v12M6 9l6 6 6-6M4 15v5h16v-5',undo:'M4 10l5-5M4 10l5 5M4 10h10a6 6 0 0 1 6 6v3',eye:'M2 12Q12 -4 22 12Q12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',off:'M3 3l18 18M3 10l-1 2q5 8 13 7M8 6q8-4 14 6l-3 4',cut:'M9 7a3 3 0 1 0-6 0 3 3 0 0 0 6 0ZM9 17a3 3 0 1 0-6 0 3 3 0 0 0 6 0ZM8 9l12 10M8 15L20 5',paint:'M3 5h14v6H3ZM18 8h3v6H10v7',wand:'M3 18l12-12 3 3L6 21ZM12 9l3 3M5 3v5M2.5 5.5h5M19 14v5M16.5 16.5h5'};
const icon=k=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="'+icons[k]+'"/></svg>';
document.querySelectorAll('[data-ico]').forEach(e=>e.insertAdjacentHTML('afterbegin',icon(e.dataset.ico)));
let slides=[],index=0,pick=-1,refFile,base='',view='result',zoom=1,drag,tool,points=[],timer;
const S=()=>slides[index],L=()=>S()?.layers[pick],frame=()=>new Promise(r=>setTimeout(r,12));
const typ=l=>({background:'배경',object:'그림',panel:'본문 도형',text:l.text?'글상자':'글자 이미지'}[l.type]);
const safe=s=>s.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,64);
const el=(tag,str='',cls='')=>{let n=document.createElement(tag);n.textContent=str;n.className=cls;return n};
function btn(t,f,cls='ghost'){let n=el('button',t,cls);n.type='button';n.onclick=f;return n}
function msg(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,4700)}
function progress(text,n=0){$('status').textContent=text;$('bar').value=n;if(!$('busy').open)$('busy').showModal()}
$('busy').oncancel=e=>e.preventDefault();
async function run(fn){try{await fn()}catch(e){console.error(e);msg(e.message||'작업을 완료하지 못했습니다.')}finally{$('busy').close()}}
function modal(t,html,opts=[]){$('dtitle').textContent=t;$('content').innerHTML=html;$('opts').replaceChildren(...opts.map(([t,f],i)=>btn(t,()=>{$('modal').close();f()},i===opts.length-1?'primary':'ghost')));$('modal').showModal()}
$('help').onclick=()=>modal('사용 방법','<p><b>1. 원본 열기</b><br>원본 PPTX 한 개를 선택하세요. 같은 슬라이드의 분리본이 있다면 먼저 ‘분리 참고본 추가’를 눌러 주세요. 두 파일을 함께 놓을 수도 있습니다.</p><p><b>2. 경계 확인</b><br>레이어 옆의 눈 아이콘으로 결과를 확인하세요. 평면 사진은 색과 윤곽으로 추정하므로 겹친 개체가 섞이거나 가려진 부분이 흐릴 수 있습니다. ‘영역 분리’에서 직접 수정할 수 있습니다.</p><p><b>3. 편집과 저장</b><br>개체를 끌어 이동하고 텍스트를 바꾸거나 크기를 줄일 수 있습니다. 글상자와 본문 도형은 PowerPoint에서 편집할 수 있습니다. 그림은 투명 PNG로 저장됩니다. OCR 오탈자를 검토하고 ‘글자 이미지’는 글자 바꾸기로 문구를 입력하세요.</p><p>일부 차트·SmartArt·복잡한 도형은 원본과 다를 수 있습니다. 그림 한 장으로 저장된 슬라이드가 가장 안정적입니다.</p><p>서체 안내　<a href="https://noonnu.cc/font_page/34" target="_blank" rel="noopener">본고딕</a> · <a href="https://noonnu.cc/font_page/35" target="_blank" rel="noopener">본명조</a> · <a href="fonts/OFL.txt" target="_blank">OFL</a></p>',[['확인',()=>{}]]);
function home(e){e?.preventDefault();if(!slides.length)return;modal('새 파일을 여시겠어요?','현재 작업은 사라집니다. 필요한 결과를 먼저 저장해 주세요.',[['취소',()=>{}],['새 파일',()=>{slides=[];setRef();$('editor').hidden=true;$('welcome').hidden=false;$('layers').replaceChildren();$('slides').replaceChildren();$('properties').replaceChildren();tool=null;window.scrollTo(0,0)}]])}
$('home').onclick=$('new').onclick=home;
function setRef(f){refFile=f;$('attach').innerHTML=f?'':icon('plus')+'분리 참고본 추가 <span>(선택)</span>';if(f)$('attach').textContent='참고본  '+f.name+'  ✕'}
$('attach').onclick=()=>refFile?setRef():$('ref').click();$('ref').onchange=e=>{setRef(e.target.files[0]);e.target.value=''};
$('choose').onclick=()=>$('upload').click();$('upload').onchange=e=>{openFiles([...e.target.files]);e.target.value=''};
for(let ev of ['dragover','dragleave','drop'])$('drop').addEventListener(ev,e=>{e.preventDefault();$('drop').classList.toggle('drag',ev==='dragover');if(ev==='drop')openFiles([...e.dataTransfer.files])});
$('sample').onclick=async()=>{await JiniFonts.ready();enter([demoSlide()],'오름의 아침')};
function openFiles(files){
 if(!files.length)return;
 if(files.length>2||files.some(f=>!f.name.toLowerCase().endsWith('.pptx')))return msg('PPTX 원본 한 개와 선택 사항인 참고본 한 개까지 열 수 있습니다.');
 if(files.length===2){
  if(/편집|layer|분리/i.test(files[0].name))files.reverse();
  modal('원본 파일을 선택하세요','다른 한 파일은 분리 참고본으로 사용합니다.');
  for(const f of files)$('content').append(btn(f.name,()=>{$('modal').close();load(f,files.find(x=>x!==f))}));return;
 }
 load(files[0],refFile);
}
function load(f,ref){run(async()=>{
 progress('슬라이드를 이미지로 변환하는 중');await frame();
 let src=await Office.read(f,(n,m)=>progress('원본 변환  '+n+' / '+m,.2*n/m));
 let guide=ref?await Office.read(ref,(n,m)=>progress('참고본 분석  '+n+' / '+m,.2+.17*n/m)):null;
 if(guide&&guide.length!==src.length){
  if(guide.length!==1)throw Error('참고본은 원본과 같은 장수 또는 교정한 한 장을 선택하세요.');
  const small=s=>{let c=make(128,72);c.getContext('2d').drawImage(s.original,0,0,128,72);return c};
  let target=small(guide[0]),scores=src.map(s=>error(small(s),target)),best=Math.min(...scores);
  if(best>32)throw Error('참고본과 비슷한 슬라이드를 찾지 못했습니다.');
  guide=Object.assign([],{[scores.indexOf(best)]:guide[0]});
 }
 let failure='';
 try{for(const [i,s] of src.entries()){
  const status=(a='')=>progress('레이어 분리  '+(i+1)+' / '+src.length+' '+a,.37+.62*i/src.length);
  status();await frame();s.method='원본 개체';
  const ref=guide?.[i];
  if(ref&&!ref.flat&&ref.layers.length>1&&ref.layers.some(l=>l.type==='text'&&l.text||l.type==='panel')){
   let rx=s.w/ref.w,ry=s.h/ref.h;
   s.layers=ref.layers.map(l=>({...l,x:l.x*rx,y:l.y*ry,w:l.w*rx,h:l.h*ry}));s.method='참고본 글상자·도형';
  }else if(s.flat){
   let rows=[];
   if($('ocr').checked&&!failure)try{rows=await JiniOCR.recognize(s.original,status)}catch(e){failure=e.message}
   status('윤곽과 배경 복원 중');
   s.layers=await Precise.split(s,rows);
   if(ref&&!ref.flat&&ref.layers.length>1&&!rows.length&&!s.layers.some(l=>l.type==='panel'))s.layers=match(s,ref);
   s.method=summary(s);
  }
  if(guide)guide[i]=null;
 }}finally{await JiniOCR.stop()}
 enter(src,f.name.replace(/\.pptx$/i,''));
 if(!failure&&src.length>1&&auditSlides().some(l=>l.warn))reviewSlides(false);if(failure)modal('일부 글자 인식 실패',failure+'<p>글자 이미지를 선택한 뒤 글자 바꾸기로 문구를 입력하거나 다시 분리하세요.</p>',[['확인',()=>{}]]);
})}
function summary(s){let n=s.layers.filter(l=>l.type==='text'&&l.text).length;return n?'글상자 '+n+'개 · 인식 결과 확인 필요':'글자 미인식 · 이미지 확인 필요'}
function enter(src,title){
 slides=src;base=title;$('name').textContent=title+'.pptx';$('welcome').hidden=true;$('editor').hidden=false;
 $('count').textContent=src.length;$('slides').replaceChildren();
 for(let [i,s] of slides.entries()){
 s.history=[];s.initial=s.layers.map(l=>({...l}));let thumb=make(232,Math.round(232*s.h/s.w));thumb.getContext('2d').drawImage(s.original,0,0,thumb.width,thumb.height);
 let b=btn(''+(i+1),()=>select(i),'');b.prepend(thumb);$('slides').append(b);
 }
 select(0);window.scrollTo(0,0);
 if(src.some(s=>s.warnings?.length))msg('일부 요소를 표시하지 못했습니다. 해당 슬라이드의 안내를 확인해 주세요.');
}
function select(i){index=i;zoom=1;pick=-1;view='result';tool=null;points=[];drag=null;[...$('slides').children].forEach((b,k)=>b.classList.toggle('active',k===i));refresh()}
function remember(){let s=S();s.history.push(s.layers.map(l=>({...l})));if(s.history.length>15)s.history.shift()}
$('undo').onclick=()=>{if(S().history.length){S().layers=S().history.pop();pick=-1;tool=null;refresh()}};
function fit(){if(!S())return;let stage=$('wrap').parentNode,w=Math.min(stage.clientWidth-34,(stage.clientHeight-34)*S().w/S().h);$('wrap').style.width=Math.max(80,w*zoom)+'px';$('zoom').textContent=Math.round(100*zoom)+'%'}
new ResizeObserver(fit).observe($('wrap').parentNode);
$('in').onclick=()=>{zoom=Math.min(5,zoom+.25);fit()};$('out').onclick=()=>{zoom=Math.max(.5,zoom-.25);fit()};
function draw(){
 let s=S();if(!s)return;if(board.width!==s.w||board.height!==s.h){board.width=s.w;board.height=s.h}
 g.clearRect(0,0,s.w,s.h);
 if(view==='orig')g.drawImage(s.original,0,0);else for(let l of s.layers)if(view==='bg'?l.type==='background':!l.hidden)g.drawImage(l.canvas,l.x,l.y,l.w,l.h);
 let l=L(),k=s.w/Math.max(150,board.clientWidth);
 if(view==='result'&&l&&!l.hidden){
  g.save();g.lineWidth=1.6*k;g.strokeStyle='#8050ff';g.setLineDash([6*k,4*k]);g.strokeRect(l.x,l.y,l.w,l.h);g.setLineDash([]);
  if(tool&&points.length){g.beginPath();for(let p of points)g.lineTo(p.x,p.y);g.closePath();g.fillStyle='#7966ff33';g.fill();g.stroke();for(let p of points){g.beginPath();g.arc(p.x,p.y,3*k,0,7);g.fillStyle='#fff';g.fill();g.stroke()}}
  g.restore()
 }
}
function refresh(){
 let s=S();if(!s)return;
 for(let id of ['result','orig','bg'])$(id).classList.toggle('active',id===view);
 $('undo').disabled=!s.history.length;$('cutTools').hidden=!tool;document.querySelector('.bottom').hidden=!!tool;
 $('num').textContent=s.layers.length;$('layers').replaceChildren();
 for(let i=s.layers.length-1;i>=0;i--){
  const l=s.layers[i],row=el('div','','row'+(i===pick?' active':'')+(l.hidden?' off':'')),b=btn('',()=>{pick=i;view='result';tool=null;refresh()},'');
  let c=make(92,68),k=Math.min(92/l.canvas.width,68/l.canvas.height);c.className='small';c.getContext('2d').drawImage(l.canvas,(92-l.canvas.width*k)/2,(68-l.canvas.height*k)/2,l.canvas.width*k,l.canvas.height*k);
  b.append(c,el('span',l.type==='background'?'배경':typ(l)+' · '+l.name));b.title=l.name;
  let eye=btn('',()=>{remember();l.hidden=!l.hidden;view='result';tool=null;refresh()},'icon');eye.innerHTML=icon(l.hidden?'off':'eye');eye.title=l.hidden?'표시':'숨기기';row.append(b,eye);$('layers').append(row);
 }
 props();fit();draw();info();
}
function info(){let s=S(),err=error(s.original,compose(s));$('info').textContent=s.w+' × '+s.h+' px　·　'+(s.method||'예제')+'　·　원본 대비 평균 색 차이 '+err.toFixed(2)+' / 255'+(s.warnings?.length?'　·　'+[...new Set(s.warnings)].join(', '):'')}
for(let id of ['result','orig','bg'])$(id).onclick=()=>{view=id;pick=-1;tool=null;refresh()};
$('show').onclick=()=>{remember();S().layers.forEach(l=>l.hidden=false);view='result';refresh()};
function pos(e){let r=board.getBoundingClientRect();return {x:Math.round((e.clientX-r.left)*board.width/r.width),y:Math.round((e.clientY-r.top)*board.height/r.height)}}
board.onpointerdown=e=>{
 if(view!=='result')return;let p=pos(e),s=S();
 if(tool){let l=L();if(p.x<l.x||p.x>l.x+l.w||p.y<l.y||p.y>l.y+l.h)return msg('선택한 레이어 안쪽을 찍어 주세요.');points.push(p);draw();return}
 pick=s.layers.findLastIndex(l=>!l.hidden&&l.type!=='background'&&p.x>=l.x&&p.x<l.x+l.w&&p.y>=l.y&&p.y<l.y+l.h&&l.canvas.getContext('2d').getImageData(Math.floor((p.x-l.x)*l.canvas.width/l.w),Math.floor((p.y-l.y)*l.canvas.height/l.h),1,1).data[3]>20);
 if(L()){drag={p,x:L().x,y:L().y};board.setPointerCapture(e.pointerId)}
 refresh();$('layers').querySelector('.active')?.scrollIntoView({block:'nearest'})
};
board.onpointermove=e=>{if(!drag||!L())return;let p=pos(e),l=L();if(!drag.saved){remember();drag.saved=true}l.x=Math.max(-l.w+4,Math.min(S().w-4,drag.x+p.x-drag.p.x));l.y=Math.max(-l.h+4,Math.min(S().h-4,drag.y+p.y-drag.p.y));draw()};
board.onpointerup=board.onpointercancel=()=>{if(drag){drag=null;refresh()}};
function props(){
 let l=L(),p=$('properties');p.replaceChildren();
 if(!l){p.textContent='레이어를 선택해 이동하거나 크기를 조정하세요.';return}
 p.append(el('b',typ(l)+'　'+l.w+' × '+l.h+' px'));
 if(l.type!=='background'){
 let range=el('input'),lab=el('label');range.type='range';range.min=20;range.max=200;range.value=Math.round(100*l.w/(l.baseW||l.w));let label=el('span','크기 '+range.value+'%');lab.append(label,range);p.append(lab);
 let started=false;range.oninput=()=>{if(!started){remember();started=true}l.baseW??=l.w;l.baseH??=l.h;let w=Math.max(1,Math.round(l.baseW*range.value/100)),h=Math.max(1,Math.round(l.baseH*range.value/100));l.x+=Math.round((l.w-w)/2);l.y+=Math.round((l.h-h)/2);l.w=w;l.h=h;label.textContent='크기 '+range.value+'%';draw()};range.onchange=refresh;
 let row=el('div','','actions');for(let [name,d] of [['앞으로',1],['뒤로',-1]]){
 let b=btn(name,()=>{remember();let a=S().layers;a.splice(pick,1);pick+=d;a.splice(pick,0,l);refresh()});b.disabled=pick+d>=S().layers.length||pick+d<1;row.append(b)}p.append(row);
 }
 let r=el('div','','actions');if(l.type==='text')r.append(btn('글자 바꾸기',()=>edit(l)));
 r.append(btn('PNG 저장',()=>savePNG(l.canvas,safe(l.name)+'.png')));p.append(r)
}
function edit(l){
 modal('글자 바꾸기','<textarea id="txt" rows="3" placeholder="새 문구를 입력하세요"></textarea><select id="face"><option value="JiniSans">본고딕</option><option value="JiniSerif">본명조</option></select><p>색상 <input type="color" id="col" value="#202039">　굵기 <input type="range" min="300" max="900" value="650" id="bold"></p>PowerPoint 글상자로 저장합니다. 기울어진 글자는 수평으로 바뀝니다.',[['취소',()=>{}],['교체',()=>{
 const t=$('txt').value.trim();if(!t)return msg('문구를 입력하세요.');
 let c=make(l.w*2,l.h*2),q=c.getContext('2d'),family=$('face').value,weight=+$('bold').value,px=JiniFonts.fit(q,t,c.width,c.height,{family,weight,scale:.97});
 q.font=weight+' '+px+'px '+family;q.textAlign='center';q.textBaseline='middle';q.fillStyle=$('col').value;
 let lines=t.split('\n');lines.forEach((line,i)=>q.fillText(line,c.width/2,c.height/2+(i-(lines.length-1)/2)*1.2*px,c.width));
 remember();l.canvas=c;l.name=t.slice(0,36);l.text=t;l.format={family,weight,color:$('col').value,size:px/2,baseW:l.w,baseH:l.h};delete l.native;refresh()
 }]]);$('txt').value=l.text||'';if(l.format){$('col').value=l.format.color;$('bold').value=l.format.weight;$('face').value=l.format.family}$('txt').focus()
}
$('clean').onclick=()=>modal('배경 설정','<p>선택한 슬라이드의 배경만 변경합니다. 단색을 선택하면 배경에 남은 흔적도 함께 사라집니다.</p><p>단색　<input id="solid" type="color" value="#ffffff"></p>',[['원래 배경',()=>{remember();S().layers[0]={...S().initial[0]};pick=0;view='result';refresh()}],['투명',()=>setBg()],['단색 적용',()=>setBg($('solid').value)]]);
function setBg(color){let s=S(),c=make(s.w,s.h),ctx=c.getContext('2d');if(color){ctx.fillStyle=color;ctx.fillRect(0,0,s.w,s.h)}
 remember();s.layers[0]={type:'background',name:'배경',x:0,y:0,w:s.w,h:s.h,canvas:c};pick=0;view='result';refresh()}
$('rerun').onclick=()=>modal('현재 슬라이드 다시 분리','<p>원본 이미지에서 글자·본문 도형·그림을 다시 찾습니다. 편집 내용은 실행 취소로 되돌릴 수 있습니다.</p><label><input type="checkbox" id="retry" checked> 글자 인식 (인터넷 필요)</label>',[['취소',()=>{}],['다시 분리',()=>run(async()=>{
 const s=S();progress('경계 분석 중');await frame();try{
 let rows=$('retry').checked?await JiniOCR.recognize(s.original,m=>progress(m)):[];
 let layers=await Precise.split(s,rows);remember();s.layers=layers;s.method=summary(s);pick=-1;view='result';tool=null;refresh()
 }finally{await JiniOCR.stop()}
})]]);
$('cut').onclick=()=>{
 if(!L())pick=0;if(L().type==='panel'||L().text)return msg('그림이나 배경 레이어를 선택하세요.');
 if(L().hidden)return msg('숨긴 레이어를 먼저 표시하세요.');
 modal('영역 분리','<p id="target"></p><p>선택한 레이어에서 대상 둘레를 따라 점을 찍고 분리 적용을 누르세요. 첫 점과 마지막 점은 자동으로 연결됩니다.</p>');
 $('target').textContent='대상 레이어　'+L().name;
 for(let [id,t] of [['smart','개체 테두리 자동 맞춤'],['polygon','그린 모양 그대로 분리'],['text','선택 영역의 글자만 분리']])$('content').append(btn(t,()=>{$('modal').close();view='result';tool=id;points=[];$('cutGuide').textContent=t+' · 3점 이상 지정';refresh()}))
};
$('back').onclick=()=>{points.pop();draw()};$('cancel').onclick=()=>{tool=null;refresh()};
$('apply').onclick=()=>run(async()=>{
 if(points.length<3)throw Error('세 점 이상 찍어 주세요.');
 let l=L(),rx=l.canvas.width/l.w,ry=l.canvas.height/l.h;
 progress('테두리와 배경을 보정하는 중');await frame();
 let res=JiniCut(l.canvas,points.map(p=>({x:(p.x-l.x)*rx,y:(p.y-l.y)*ry})),tool);
 remember();l.canvas=res.canvas;let u=res.layer;u.x=l.x+Math.round(u.x/rx);u.y=l.y+Math.round(u.y/ry);u.w=Math.max(1,Math.round(u.w/rx));u.h=Math.max(1,Math.round(u.h/ry));
 S().layers.splice(++pick,0,u);tool=null;refresh()
});
function download(b,n){let a=el('a');a.href=URL.createObjectURL(b);a.download=n;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
const png=c=>new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('PNG를 생성할 수 없습니다.')),'image/png'));
async function savePNG(c,n){download(await png(c),n)}
function auditSlides(){
 return slides.map((s,i)=>{
  const live=s.layers.filter(l=>!l.hidden),txt=live.filter(l=>l.type==='text'&&l.text?.trim()).length;
  const images=live.filter(l=>l.type==='object').length,panels=live.filter(l=>l.type==='panel').length;
  let notes=[];
  if(!txt)notes.push('글상자 없음');
  if(!images&&!panels)notes.push('분리 그림·도형 없음');
  if(live.some(l=>l.type==='text'&&!l.text))notes.push('이미지 글자 남음');
  if(s.warnings?.length)notes.push('표시 누락 가능');
  return {i,txt,images,panels,warn:notes.join(' · ')}
 })
}
function reviewSlides(saving){
 const list=auditSlides(),bad=list.filter(l=>l.warn);
 if(saving&&!bad.length)return exportPpt();
 modal('전체 '+list.length+'장 검수','<p>글상자가 있는 슬라이드 <b>'+list.filter(l=>l.txt).length+' / '+list.length+'장</b> · 확인 필요 '+bad.length+'장</p><p>아래에서 슬라이드를 선택해 확인하세요. 자동 검사는 표시 중인 개체 수를 세며 오탈자와 윤곽은 직접 확인해야 합니다.</p><div id="auditList" style="max-height:45vh;overflow:auto"></div>',[['닫기',()=>{}],[bad.length?'현재 상태로 저장':'PPTX 저장',exportPpt]]);
 for(let item of list){
  let button=btn((item.i+1)+'장　글상자 '+item.txt+' · 그림 '+item.images+' · 도형 '+item.panels+(item.warn?'　'+item.warn:''),()=>{$('modal').close();select(item.i)});
  button.style.cssText='display:block;text-align:left;width:100%;height:auto;white-space:normal;line-height:1.6;padding:8px;color:'+(item.warn?'#a63d14':'#272445');
  $('auditList').append(button)
 }
}
$('review').onclick=()=>reviewSlides(false);
$('save').onclick=()=>reviewSlides(true);
const exportPpt=()=>run(async()=>{
 if(slides.some(s=>s.layers.every(l=>l.hidden)))throw Error('레이어가 모두 숨겨진 슬라이드가 있습니다.');
 progress('PPTX 생성 중');await frame();let file=await Office.write(slides,(n,m)=>progress('PPTX 저장  '+n+' / '+m,n/m));download(file,safe(base)+'_레이어.pptx')
});
$('png').onclick=()=>{
 modal('PNG 저장','');for(let [t,f] of [['현재 슬라이드 원본',()=>savePNG(S().original,safe(base)+'_'+(index+1)+'_원본.png')],['현재 슬라이드 분리 결과',()=>savePNG(compose(S()),safe(base)+'_'+(index+1)+'.png')],['현재 슬라이드 레이어 ZIP',()=>zipPNG([S()],true)],['전체 슬라이드 원본 ZIP',()=>zipPNG(slides,false)],['전체 슬라이드 레이어 ZIP',()=>zipPNG(slides,true)]])$('content').append(btn(t,()=>{$('modal').close();run(f)}))
};
async function zipPNG(list,objects){
 let zip=new JSZip();progress('PNG 묶음 생성 중');await frame();
 for(let s of list){let folder=String(slides.indexOf(s)+1).padStart(3,'0');if(objects){for(let [j,l] of s.layers.entries())zip.file(folder+'/'+String(j).padStart(3,'0')+'_'+typ(l)+'_'+safe(l.name)+'.png',await png(l.canvas))}else zip.file(folder+'.png',await png(s.original));progress('PNG 묶음 생성 중',(list.indexOf(s)+1)/list.length)}
 download(await zip.generateAsync({type:'blob'}),safe(base)+(objects?'_레이어':'_슬라이드')+'.zip')
}
document.addEventListener('keydown',e=>{if(!S()||document.querySelector('dialog[open]'))return;
 if(e.key==='Escape'){tool=null;pick=-1;refresh()}
 if(e.ctrlKey&&e.key==='z'){e.preventDefault();$('undo').click()}
 if(tool&&e.key==='Enter')$('apply').click();
});
showDemo();
})();