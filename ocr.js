// 인식용 파일만 CDN에서 가져온다. 슬라이드는 이 브라우저의 작업자에게만 전달한다.
(() => {
  'use strict';
  const cdn='https://cdn.jsdelivr.net/npm/', js=cdn+'tesseract.js@6.0.1/dist/';
  const network='문자 인식 엔진을 시작할 수 없습니다. 인터넷 연결과 cdn.jsdelivr.net 접근을 확인한 뒤 다시 시도하세요.';
  const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
  let worker=null, queue=Promise.resolve(), generation=0, active=null, notify=()=>{};
  const cancelled=()=>new Error('문자 인식을 중단했습니다.');
  function withDeadline(task,ms,message,signal){
    return new Promise((resolve,reject)=>{
      const cancel=()=>reject(cancelled()), timer=setTimeout(()=>reject(new Error(message)),ms);
      if(signal.aborted)cancel();
      else signal.addEventListener('abort',cancel,{once:true});
      Promise.resolve(task).then(resolve,reject).finally(()=>{
        clearTimeout(timer); signal.removeEventListener('abort',cancel);
      });
    });
  }
  function loadScript(signal){
    if(window.Tesseract?.createWorker)return Promise.resolve();
    return new Promise((ok,no)=>{
      const s=document.createElement('script');
      const done=(error)=>{s.remove();signal.removeEventListener('abort',abort);error?no(error):ok()};
      const abort=()=>done(cancelled());
      signal.addEventListener('abort',abort,{once:true});
      s.src=js+'tesseract.min.js';s.crossOrigin='anonymous';s.referrerPolicy='no-referrer';
      s.onload=()=>done(window.Tesseract?.createWorker?null:new Error(network));
      s.onerror=()=>done(new Error(network));document.head.appendChild(s);
    });
  }
  async function language(code,signal){
    const url=cdn+'@tesseract.js-data/'+code+'@1.0.0/4.0.0_best_int/'+code+'.traineddata.gz';
    const res=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'force-cache'});
    if(!res.ok)throw new Error(network);
    const data=new Uint8Array(await res.arrayBuffer());
    if(data.length<50000)throw new Error(network);
    return {code,data};
  }
  async function start(signal){
    await loadScript(signal);
    if(signal.aborted)throw cancelled();
    notify('한글과 영문 인식 자료 준비 중');
    const langs=await Promise.all(['kor','eng'].map(code=>language(code,signal)));
    if(signal.aborted)throw cancelled();
    const w=await window.Tesseract.createWorker(langs,1,{
      workerPath:js+'worker.min.js',corePath:cdn+'tesseract.js-core@6.0.0',
      cacheMethod:'none',gzip:true,workerBlobURL:true,
      logger:m=>{
        if(m.status==='recognizing text')notify('글자 인식 중 · '+Math.round(m.progress*100)+'%');
      },
      errorHandler:()=>{}
    });
    try{
      if(signal.aborted)throw cancelled();
      await w.setParameters({tessedit_pageseg_mode:'11',user_defined_dpi:'250',preserve_interword_spaces:'1'});
      if(signal.aborted)throw cancelled();
      return w;
    }catch(e){await w.terminate();throw e}
  }
  async function prepare(signal){
    if(worker)return worker;
    for(let n=0;n<2;n++){
      const attempt=new AbortController(),abort=()=>attempt.abort();
      signal.addEventListener('abort',abort,{once:true});
      try{
        if(signal.aborted)throw cancelled();
        notify(n?'인식 자료 다시 불러오는 중':'문자 인식 엔진 준비 중');
        worker=await withDeadline(start(attempt.signal),n?45000:30000,network,attempt.signal);
        return worker;
      }catch(e){
        attempt.abort();
        if(signal.aborted)throw cancelled();
        if(n)throw new Error(network);
      }finally{signal.removeEventListener('abort',abort)}
    }
  }
  // 인식 결과의 단어 위치를 이용해 옆쪽 카드와 제목을 구분하고 한글 자간을 복구한다.
  function parse(tsv,sx,sy,width,height){
    const rows=new Map(),out=[];
    for(const line of (tsv||'').split(/\r?\n/)){
      const a=line.split('\t');if(a[0]!=='5'||a.length<12)continue;
      const [x,y,w,h,confidence]=a.slice(6,11).map(Number);
      const text=a.slice(11).join(' ').trim().normalize('NFC');
      if(!text||!(w>0&&h>0)||!Number.isFinite(x+y+confidence))continue;
      const key=a.slice(1,5).join('/');
      if(!rows.has(key))rows.set(key,[]);
      rows.get(key).push({x,y,w,h,confidence,text});
    }
    function finish(group){
      if(!group?.length)return;
      let text='',score=0,total=0,x0=Infinity,y0=Infinity,x1=0,y1=0,prev;
      for(const w of group){
        if(prev){
          const gap=w.x-prev.x-prev.w,em=Math.max(w.h,prev.h);
          const hangul=/[가-힣]$/.test(prev.text)||/^[가-힣]/.test(w.text);
          if(gap>em*(hangul?.19:.075)&&!/^[.,:;!?)%\]]/.test(w.text)&&!/[([‘“]$/.test(prev.text))text+=' ';
        }
        text+=w.text;score+=w.confidence*w.text.length;total+=w.text.length;
        x0=Math.min(x0,w.x);y0=Math.min(y0,w.y);x1=Math.max(x1,w.x+w.w);y1=Math.max(y1,w.y+w.h);prev=w;
      }
      const x=clamp(Math.floor(x0/sx),0,width),y=clamp(Math.floor(y0/sy),0,height);
      const w=clamp(Math.ceil(x1/sx),0,width)-x,h=clamp(Math.ceil(y1/sy),0,height)-y;
      const confidence=clamp(Math.round(score/total),0,100);
      if(!/[가-힣A-Za-z0-9]/.test(text)||w<3||h<4||h>height*.72||confidence<22||(text.length===1&&confidence<66))return;
      out.push({x,y,w,h,text,confidence});
    }
    for(const words of rows.values()){
      let group=[],prev;
      for(const w of words.sort((a,b)=>a.x-b.x)){
        if(prev&&w.x-prev.x-prev.w>1.12*Math.max(w.h,prev.h)){finish(group);group=[]}
        group.push(w);prev=w;
      }
      finish(group);
    }
    return out.sort((a,b)=>a.y-b.y||a.x-b.x);
  }
  // 양쪽 명도가 크게 다른 사진에서도 어두운 배경의 흰 글씨를 읽도록 지역별로 반전한다.
  function preprocess(canvas){
    const w=canvas.width,h=canvas.height,scale=Math.min(2.5,2450/Math.max(w,h),Math.sqrt(4e6/(w*h)));
    const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
    const g=c.getContext('2d',{willReadFrequently:true}),W=c.width,H=c.height;
    g.fillStyle='white';g.fillRect(0,0,W,H);g.imageSmoothingQuality='high';g.drawImage(canvas,0,0,W,H);
    const im=g.getImageData(0,0,W,H),d=im.data,stride=W+1,sum=new Uint32Array(stride*(H+1));
    for(let y=0;y<H;y++){
      let row=0;
      for(let x=0;x<W;x++){
        const i=(y*W+x)*4,k=(y+1)*stride+x+1,gray=(d[i]*77+d[i+1]*150+d[i+2]*29)>>8;
        d[i]=gray;row+=gray;sum[k]=sum[k-stride]+row;
      }
    }
    const r=clamp(Math.round(Math.min(W,H)*.025),12,45);
    for(let y=0;y<H;y++){
      const top=Math.max(0,y-r),bottom=Math.min(H,y+r+1);
      for(let x=0;x<W;x++){
        const left=Math.max(0,x-r),right=Math.min(W,x+r+1),i=(y*W+x)*4;
        const avg=(sum[bottom*stride+right]-sum[top*stride+right]-sum[bottom*stride+left]+sum[top*stride+left])/((bottom-top)*(right-left));
        const difference=avg<116?d[i]-avg:avg-d[i];
        d[i]=d[i+1]=d[i+2]=255-Math.max(0,difference-13)*2.65;
      }
    }
    g.putImageData(im,0,0);return c;
  }
  async function release(){const old=worker;worker=null;if(old)await old.terminate().catch(()=>{})}
  async function stop(){generation++;active?.abort();await release()}
  function recognize(canvas,progress=()=>{}){
    const ticket=generation;
    const job=queue.then(async()=>{
      if(ticket!==generation)throw cancelled();
      if(!canvas?.width||!canvas.height)throw new Error('분석할 슬라이드 이미지가 비어 있습니다.');
      const ctrl=new AbortController(),signal=ctrl.signal;
      active=ctrl;notify=typeof progress==='function'?progress:()=>{};
      let input;
      try{
        const w=await prepare(signal);
        if(signal.aborted)throw cancelled();
        notify('글자 윤곽 추출 중');input=preprocess(canvas);
        const result=await withDeadline(w.recognize(input,{}, {text:false,tsv:true}),90000,'인식 시간이 초과됐습니다. 슬라이드를 나누거나 범위를 줄여 다시 시도하세요.',signal);
        if(signal.aborted)throw cancelled();
        return parse(result.data.tsv,input.width/canvas.width,input.height/canvas.height,canvas.width,canvas.height);
      }catch(e){
        await release();
        if(signal.aborted)throw cancelled();
        if(e.message===network||e.message?.startsWith('인식 시간이'))throw e;
        throw new Error('글자 인식에 실패했습니다. 브라우저를 새로 열거나 더 작은 이미지로 다시 시도하세요.');
      }finally{if(input)input.width=input.height=1;active=null;notify=()=>{}}
    });
    queue=job.catch(()=>{});return job;
  }
  window.JiniOCR=Object.freeze({recognize,stop});
})();
