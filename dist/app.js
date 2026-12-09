"use strict";
const $ = id => document.getElementById(id);
const video = $("video"), music = $("music"), canvas = $("canvas");
const ctx = canvas.getContext("2d",{alpha:false});
const dim = {wide:[1280,720],tall:[720,1280],square:[720,720]};
let captions=[], clipURL, musicURL, renderedURL, graph, pack, converter, loading=false, ready=false, playing=false;
let clipName="", audioOnly=false, loadNumber=0, previewRun=null, cuts=[], omissions=[], undo=[];
const n=id=>$(id).valueAsNumber;
const valid=(...values)=>values.every(Number.isFinite);
const clamp=(v,lo,hi)=>Math.min(Math.max(v,lo),hi);
const f=x=>Number(x).toFixed(2);
const status=x=>{$("status").textContent=x;};
const time=x=>{
  const units=Math.max(0,Math.floor((x+1e-6)*100));
  return String(Math.floor(units/6000)).padStart(2,"0")+":"+String(Math.floor(units/100)%60).padStart(2,"0")+"."+String(units%100).padStart(2,"0");
};
const cut=()=>{
  const start=n("start"), end=n("end");
  return ready&&valid(start,end)&&start>=0&&end<=video.duration+.005&&end-start>=.12 ? [start,Math.min(end,video.duration)] : null;
};
function portions(){
  const span=cut();
  if(!span)return [];
  const [a,b]=span;
  const bounds=[...new Set([a,b,...cuts,...omissions.flat()].filter(t=>t>=a&&t<=b))].sort((x,y)=>x-y);
  return bounds.slice(0,-1).map((start,i)=>{
    const end=bounds[i+1],mid=(start+end)/2;
    return {a:start,b:end,skip:omissions.some(([l,r])=>mid>=l&&mid<r)};
  });
}
function kept(){
  const r=[];
  for(const p of portions())if(!p.skip){
    if(r.at(-1)?.[1]===p.a)r.at(-1)[1]=p.b;
    else r.push([p.a,p.b]);
  }
  return r;
}
const total=r=>r.reduce((sum,[a,b])=>sum+b-a,0);
const offset=(r,i,t=r[i][0])=>total(r.slice(0,i))+Math.max(0,t-r[i][0]);
function remember(){undo.push({cuts:[...cuts],omissions:omissions.map(o=>[...o])});if(undo.length>30)undo.shift();}
function drawSections(){
  const bar=$("cuts"),list=$("sections");bar.replaceChildren();list.replaceChildren();
  const p=portions(),scale=t=>(100*t/video.duration)+"%";
  if(p.length<2&&p.every(x=>!x.skip))return;
  p.forEach((part,i)=>{
    if(i>0){const marker=document.createElement("span");marker.className="divider";marker.style.left=scale(part.a);bar.append(marker);}
    if(part.skip){const block=document.createElement("span");block.className="skip";block.style.left=scale(part.a);block.style.width=scale(part.b-part.a);bar.append(block);}
    const li=document.createElement("li"),label=document.createElement("strong"),btn=document.createElement("button");
    li.dataset.removed=String(part.skip);label.textContent=time(part.a)+" to "+time(part.b);
    btn.className="secondary";btn.textContent=part.skip?"Restore":"Remove";
    btn.disabled=!!pack;btn.setAttribute("aria-label",btn.textContent+" section "+(i+1));
    btn.addEventListener("click",()=>{
      if(pack)return;stopPreview();
      if(!part.skip&&total(kept())-(part.b-part.a)<.12){status("Keep at least 0.12 seconds in your edit.");return;}
      remember();
      if(part.skip) omissions=omissions.flatMap(([l,r])=>r<=part.a||l>=part.b?[[l,r]]:[...(l<part.a?[[l,part.a]]:[]),...(r>part.b?[[part.b,r]]:[])]);
      else omissions.push([part.a,part.b]);
      controls();drawSections();status(part.skip?"Section restored.":"Section removed. Preview or export to hear and see the cut.");
    });
    li.append(label,btn);list.append(li);
  });
}
const gripIds=["leftGrip","rightGrip"];
function gripState(start,end){
  const duration=ready?Math.floor(video.duration*100)/100:0;
  const ratio=t=>duration?clamp(t/duration,0,1)*100:0;
  const a=Number.isFinite(start)?start:0,b=Number.isFinite(end)?end:duration;
  const [left,right]=gripIds.map($);
  for(const [grip,v,min,max] of [[left,a,0,b-.12],[right,b,a+.12,duration]]){
    grip.disabled=!ready||!!pack;grip.style.left=ratio(v)+"%";
    grip.setAttribute("aria-valuemin",f(Math.max(0,min)));
    grip.setAttribute("aria-valuemax",f(Math.max(0,max)));
    grip.setAttribute("aria-valuenow",f(v));grip.setAttribute("aria-valuetext",f(v)+" seconds");
  }
}
const mainSpeed=()=>Number($("clipRate").value)||1;
const overlaySpeed=()=>Number($("musicRate").value)||1;
const overlayDelay=()=>Math.max(0,n("musicDelay")||0);
const isAudioOut=()=>$("outputType").value==="audio";
const supported = ()=>typeof MediaRecorder!=="undefined"&&(isAudioOut()||typeof canvas.captureStream==="function");
function applyRates(){
  video.preservesPitch=true;music.preservesPitch=true;
  video.playbackRate=mainSpeed();music.playbackRate=overlaySpeed();
}
const revoke=u=>{if(u?.startsWith("blob:"))URL.revokeObjectURL(u);};
const formatOptions={video:[["auto","Automatic (fastest)"],["mp4","MP4 (most devices)"],["webm","WebM"],["mkv","MKV"]],audio:[["auto","Automatic (fastest)"],["mp3","MP3 (smaller file)"],["wav","WAV (uncompressed)"],["aac","AAC"],["ogg","Ogg"]]};
const fileTypes={mp4:"video/mp4",webm:"video/webm",mkv:"video/x-matroska",mp3:"audio/mpeg",wav:"audio/wav",aac:"audio/aac",ogg:"audio/ogg",m4a:"audio/mp4"};
function formatHint(){
  $("formatNote").textContent=$("format").value==="auto"?
    "Automatic uses a format your browser can record.":
    "The browser may download a converter the first time you use this format. Your media is not uploaded.";
}
function setupFormats(keep=false){
  const selector=$("format"),old=selector.value;
  const options=formatOptions[$("outputType").value];
  selector.replaceChildren(...options.map(([value,label])=>new Option(label,value)));
  if(keep&&options.some(([v])=>v===old))selector.value=old;
  formatHint();
}
function converted(blob,format){
  return blob.arrayBuffer().then(source=>new Promise((resolve,reject)=>{
    if(!converter)converter=new Worker("convert-worker.js?v=2");
    const worker=converter;
    function clean(){
      clearTimeout(timeout);worker.removeEventListener("message",onmsg);worker.removeEventListener("error",onerr);
    }
    function abort(message){
      clean();worker.terminate();converter=null;reject(new Error(message));
    }
    const timeout=setTimeout(()=>abort("The converter took too long."),180000);
    function onerr(){abort("Could not start the format converter.");}
    function onmsg({data}){
      if(data.kind==="status"){status(data.text);return;}
      if(data.kind==="error"){abort(data.message);return;}
      if(data.kind==="done"){clean();resolve(new Blob([data.file],{type:fileTypes[format]}));}
    }
    worker.addEventListener("message",onmsg);worker.addEventListener("error",onerr);
    worker.postMessage({source,format},[source]);
  }));
}
function offerDownload(blob,ext){
  revoke(renderedURL);renderedURL=URL.createObjectURL(blob);
  const link=$("download");link.href=renderedURL;
  link.download=(clipName.replace(/\.[^.]+$/,"").replace(/[^\w-]+/g,"-").slice(0,70)||"clip")+"-cliproom."+ext;
  link.textContent="Download "+ext.toUpperCase();link.hidden=false;
}
function controls(){
  const span=cut(), busy=!!pack, keptDuration=total(kept());
  for(const id of ["source","demo","demoAudio","appendFile","joinDemo","outputType","format","ratio","fit","musicFile","clipVolume","musicVolume","clipRate","musicRate","musicDelay","removeMusic"]) $(id).disabled=busy||loading;
  for(const id of ["seek","start","end","markStart","markEnd","addCaption","capStart","capEnd","caption"]) $(id).disabled=!ready||busy;
  for(const button of $("captions").querySelectorAll("button")) button.disabled=busy;
  $("play").disabled=!span||keptDuration<.12||busy;
  $("splitHere").disabled=!span||busy;
  $("undoCut").disabled=!undo.length||busy;
  for(const button of $("sections").querySelectorAll("button"))button.disabled=busy;
  $("export").disabled=!span||keptDuration<.12||busy||!supported();
  $("export").textContent=busy?"Exporting…":isAudioOut()?"Export audio":"Export video";
  $("guideSource").disabled=busy||loading;
  $("quickCaption").disabled=$("quickAdd").disabled=!span||busy||audioOnly;
  $("guideExport").textContent=isAudioOut()?"Export audio":"Export video";
  $("cancelExport").hidden=!(pack?.started&&!pack.closing);
  for(const button of $("templates").children){
    button.disabled=!ready||busy||audioOnly;
    button.setAttribute("aria-pressed",String(ready&&!audioOnly&&button.dataset.ratio===$("ratio").value&&button.dataset.fit===$("fit").value));
  }
  $("appendLabel").hidden=!ready||!audioOnly;$("joinHelp").hidden=!ready||!audioOnly;$("joinDemo").hidden=!ready||!audioOnly;
  $("play").textContent=playing&&!busy?"Pause":"Play selection";
  $("length").textContent=span?f(keptDuration)+" sec selected":ready?"Set a valid range":"No clip";
  if(span&&mainSpeed()!==1)$("length").textContent+=" · "+f(keptDuration/mainSpeed())+" sec output";
  $("selection").style.left=span?(span[0]/video.duration*100)+"%":"0";
  $("selection").style.width=span?((span[1]-span[0])/video.duration*100)+"%":"0";
  gripState(n("start"),n("end"));
}
function draw(){
  const w=canvas.width,h=canvas.height;
  ctx.fillStyle="#101114";ctx.fillRect(0,0,w,h);
  if(!ready||video.readyState<2)return;
  if(audioOnly){
    let w2=w*.56,h2=h*.20;
    const gradient=ctx.createLinearGradient((w-w2)/2,h/2,(w+w2)/2,h/2);
    gradient.addColorStop(0,"#688445");gradient.addColorStop(.55,"#ddf997");gradient.addColorStop(1,"#688445");
    ctx.fillStyle=gradient;
    for(let i=0;i<36;i++){
      const bar=h2*(.24+.75*Math.abs(Math.sin(i*.79)*Math.cos(i*.37)));
      ctx.fillRect((w-w2)/2+i*w2/36,(h-bar)/2,w2/67,bar);
    }
    ctx.fillStyle="#f4f5ee";ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="700 "+Math.round(Math.min(w,h)*.033)+"px system-ui";
    ctx.fillText("AUDIO PREVIEW",w/2,h*.69);
    return;
  }
  if(!video.videoWidth)return;
  const sx=w/video.videoWidth,sy=h/video.videoHeight,scale=$("fit").value==="cover"?Math.max(sx,sy):Math.min(sx,sy);
  const vw=video.videoWidth*scale,vh=video.videoHeight*scale;
  ctx.drawImage(video,(w-vw)/2,(h-vh)/2,vw,vh);
  const t=video.currentTime, active=captions.filter(c=>c.a<=t&&t<c.b).at(-1);
  if(!active)return;
  const size=Math.round(Math.min(w,h)*.066), line=size*1.27;
  ctx.font="700 "+size+"px system-ui,sans-serif";
  ctx.textAlign="center";ctx.textBaseline="middle";
  const lines=[];
  for(const paragraph of active.text.split("\n")){
    let result="";
    for(const word of paragraph.split(/\s+/).filter(Boolean)){
      if(result&&ctx.measureText(result+" "+word).width>w*.86){lines.push(result);result=word;}
      else result+=(result?" ":"")+word;
    }
    if(result)lines.push(result);
  }
  const y=active.position==="top"?Math.max(h*.11,size*1.3):h-Math.max(h*.11,size*1.3)-(lines.length-1)*line;
  lines.forEach((s,i)=>{
    const yp=y+i*line, bw=Math.min(ctx.measureText(s).width,w*.86)+size*.60;
    ctx.fillStyle="rgba(7,9,8,.83)";ctx.fillRect((w-bw)/2,yp-line*.49,bw,line*.98);
    ctx.fillStyle="#fff";ctx.fillText(s,w/2,yp,w*.86);
  });
}
function sync(){
  if(!ready)return;
  $("time").textContent=time(video.currentTime);
  $("seek").value=video.currentTime;
  $("needle").style.left=(100*video.currentTime/video.duration)+"%";
}
function updateRatio(){
  [canvas.width,canvas.height]=dim[$("ratio").value];
  $("outSize").textContent=canvas.width+" × "+canvas.height;
  draw();controls();
}
function audio(){
  if(graph)return graph;
  const A=window.AudioContext||window.webkitAudioContext;
  if(!A)throw new Error("This browser does not support audio mixing.");
  const ac=new A(), route=ac.createMediaStreamDestination(), monitor=ac.createGain();
  monitor.connect(ac.destination);
  const gains=[video,music].map(el=>{
    const s=ac.createMediaElementSource(el), g=ac.createGain();
    s.connect(g);g.connect(route);g.connect(monitor);return g;
  });
  graph={ac,route,monitor,gains};
  levels();return graph;
}
function levels(){if(graph){graph.gains[0].gain.value=n("clipVolume");graph.gains[1].gain.value=n("musicVolume");}}
function seekTo(el,t){
  if(Math.abs(el.currentTime-t)<.012&&el.readyState>=2&&!el.seeking)return Promise.resolve();
  return new Promise((res,rej)=>{
    const done=()=>{clearTimeout(timer);el.removeEventListener("seeked",done);res();};
    const timer=setTimeout(()=>{el.removeEventListener("seeked",done);el.readyState>=2&&!el.seeking?res():rej(new Error("Could not seek this media."));},2500);
    el.addEventListener("seeked",done,{once:true});
    el.currentTime=t;
  });
}
function stopPreview(){
  playing=false;previewRun=null;video.pause();music.pause();controls();
}
function musicTime(sourceElapsed){return (sourceElapsed/mainSpeed()-overlayDelay())*overlaySpeed();}
async function cueMusic(t){
  const at=musicTime(t);
  if(!musicURL||!Number.isFinite(music.duration)||at>=music.duration)return;
  await seekTo(music,Math.max(0,at));
}
function playMusic(t){
  const at=musicTime(t);
  if(musicURL&&Number.isFinite(music.duration)&&at>=-.01&&at<music.duration)return music.play();
  return Promise.resolve();
}
function overlayTick(run){
  if(!run||run.jumping||run.overlayStarted||!musicURL||!Number.isFinite(music.duration))return;
  const elapsed=offset(run.ranges,run.idx,video.currentTime), at=musicTime(elapsed);
  if(at>=0&&at<music.duration){
    run.overlayStarted=true;
    if(music.paused)playMusic(elapsed).catch(()=>{});
  }
}
async function preview(){
  if(playing){stopPreview();return;}
  const ranges=kept();if(!ranges.length||pack)return;
  try{
    const g=audio();await g.ac.resume();applyRates();
    let idx=ranges.findIndex(([a,b])=>video.currentTime>=a&&video.currentTime<b-.07);
    const t=idx<0?ranges[0][0]:video.currentTime;idx=Math.max(0,idx);
    const elapsed=offset(ranges,idx,t);
    await Promise.all([seekTo(video,t),cueMusic(elapsed)]);
    previewRun={ranges,idx,jumping:false};playing=true;controls();
    await Promise.all([video.play(),playMusic(elapsed)]);
  }catch(e){stopPreview();status("Playback could not start: "+e.message);}
}
function inputRange(){stopPreview();controls();drawSections();draw();}
async function nextPart(run,isExport){
  if(run.jumping||run.closing)return;
  if(run.idx+1>=run.ranges.length){if(isExport)finishExport();else stopPreview();return;}
  run.jumping=true;
  if(isExport&&run.rec.state==="recording")run.rec.pause();
  video.pause();music.pause();run.idx++;
  const t=run.ranges[run.idx][0],elapsed=offset(run.ranges,run.idx);
  try{
    await Promise.all([seekTo(video,t),cueMusic(elapsed)]);
    if(isExport?pack!==run||run.closing:previewRun!==run)return;
    draw();
    if(isExport&&run.rec.state==="paused")run.rec.resume();
    await Promise.all([video.play(),playMusic(elapsed)]);
    run.jumping=false;
  }catch(e){
    if(isExport){run.failure="Could not join the kept sections. "+e.message;finishExport(true);}
    else{stopPreview();status("Could not preview the next section. "+e.message);}
  }
}
function renderCaptions(){
  const list=$("captions");list.replaceChildren();
  captions.forEach((c,i)=>{
    const li=document.createElement("li"), text=document.createElement("span"), bt=document.createElement("button");
    text.textContent=f(c.a)+"–"+f(c.b)+"s · "+c.text;
    bt.textContent="Remove";bt.className="secondary";bt.setAttribute("aria-label","Remove caption "+(i+1));
    bt.addEventListener("click",()=>{captions.splice(i,1);renderCaptions();draw();});
    li.append(text,bt);list.append(li);
  });
}
function mediaReady(el){
  return new Promise((res,rej)=>{
    const clean=()=>{clearTimeout(timer);el.removeEventListener("loadeddata",ok);el.removeEventListener("error",bad);};
    const ok=()=>{clean();res();};const bad=()=>{clean();rej(new Error("Your browser could not read that file."));};
    const timer=setTimeout(bad,12000);
    el.addEventListener("loadeddata",ok,{once:true});el.addEventListener("error",bad,{once:true});
  });
}
async function loadClip(url,name,previous=null){
  stopPreview();if(!previous)clearOverlay();const seq=++loadNumber;
  $("saveJoined").hidden=true;$("saveJoined").removeAttribute("href");
  ready=false;loading=true;captions=[];cuts=[];omissions=[];undo=[];renderCaptions();drawSections();controls();
  $("welcome").hidden=false;
  $("download").hidden=true;revoke(renderedURL);renderedURL=null;
  revoke(clipURL);clipURL=url;clipName=name;
  $("filename").textContent="Loading "+name+"…";status("Opening clip…");
  try{
    const pending=mediaReady(video);video.src=url;video.load();await pending;
    if(seq!==loadNumber)return;
    if(!Number.isFinite(video.duration)||video.duration<.12)throw new Error("Choose a video or audio clip at least 0.12 seconds long.");
    audioOnly=!video.videoWidth;$("outputType").value=audioOnly?"audio":"video";setupFormats(true);
    const length=Math.floor(video.duration*100)/100;
    ready=true;$("welcome").hidden=true;
    for(const id of ["seek","start","end","capStart","capEnd"])$(id).max=video.duration;
    $("start").value=0;$("end").value=length;$("capStart").value=0;$("capEnd").value=Math.min(3,length);
    if(previous){
      cuts=[...new Set([...previous.cuts,...previous.boundaries])];omissions=previous.omissions;
      captions=previous.captions;undo=previous.undo;
      $("start").value=previous.start;$("end").value=previous.extend?length:previous.end;
      renderCaptions();
    }
    $("filename").textContent=name+" · "+f(video.duration)+" sec";
    status(supported()?"Clip ready.":"Clip ready. To export, open this in desktop Chrome or Edge.");
    [...$("ticks").children].forEach((el,i)=>{el.textContent=f(video.duration*i/4)+"s";});
    sync();draw();drawSections();
  }catch(e){
    if(seq!==loadNumber)return;
    $("filename").textContent="No clip selected.";status(e.message+" Try MP4 for video or WAV/MP3 for audio.");
  }finally{if(seq===loadNumber){loading=false;controls();}}
}
function finishExport(cancelled=false){
  if(!pack||pack.closing)return;
  const p=pack;p.closing=true;p.cancelled||=cancelled;p.wallSeconds=(performance.now()-p.recordedAt)/1000;
  clearTimeout(p.watch);video.pause();music.pause();
  if(p.rec.state!=="inactive")p.rec.stop();
}
function tick(){
  requestAnimationFrame(tick);
  if(!ready)return;
  if(!video.paused||video.seeking||pack||previewRun){draw();sync();}
  overlayTick(pack?.started?pack:previewRun);
  if(pack&&!pack.closing&&pack.started&&!pack.jumping){
    $("progress").value=clamp(offset(pack.ranges,pack.idx,video.currentTime)/pack.duration,0,1);
    if(video.currentTime>=pack.ranges[pack.idx][1]-.008||video.ended)nextPart(pack,true);
  }else if(playing&&previewRun&&!previewRun.jumping&&(video.currentTime>=previewRun.ranges[previewRun.idx][1]-.008||video.ended))nextPart(previewRun,false);
}
async function render(){
  const ranges=kept(),duration=total(ranges);if(duration<.12||pack||!supported())return;
  stopPreview();
  const a=ranges[0][0];
  let g,p,stream;
  $("download").hidden=true;
  try{
    g=audio();await g.ac.resume();applyRates();
    const audioExport=isAudioOut(), target=$("format").value;
    const mime=(audioExport?["audio/webm;codecs=opus","audio/ogg;codecs=opus","audio/webm"]:(target==="webm"||target==="mkv"?["video/webm;codecs=vp8,opus","video/webm"]:["video/mp4;codecs=avc1.42001f,mp4a.40.2","video/webm;codecs=vp8,opus","video/webm"])).find(t=>MediaRecorder.isTypeSupported(t));
    stream=audioExport?new MediaStream():canvas.captureStream(30);
    for(const track of g.route.stream.getAudioTracks())stream.addTrack(track);
    const rec=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),...(audioExport?{audioBitsPerSecond:128000}:{videoBitsPerSecond:3500000})});
    p={rec,ranges,duration,idx:0,jumping:false,stream,chunks:[],started:false,cancelled:false,watch:null};pack=p;controls();
    $("progress").hidden=false;$("progress").value=0;status("Preparing export…");
    rec.ondataavailable=e=>{if(e.data.size)p.chunks.push(e.data);};
    rec.onstop=async()=>{
      clearTimeout(p.watch);p.stream.getVideoTracks().forEach(t=>t.stop());
      g.monitor.gain.value=1;$("progress").hidden=true;
      try{
        if(p.cancelled||!p.chunks.length){status(p.failure||"No file was produced. Try a shorter clip.");return;}
        const kind=rec.mimeType||p.chunks[0].type||"video/webm",ext=/mp4/i.test(kind)?(audioExport?"m4a":"mp4"):/ogg/i.test(kind)?"ogg":"webm";
        let blob=new Blob(p.chunks,{type:kind});p.chunks=[];
        if(ext==="webm")blob=await ClipWebm.fix(blob,p.wallSeconds);
        if(target==="auto"||target===ext){offerDownload(blob,ext);status("Export ready.");return;}
        status("Preparing "+target.toUpperCase()+" conversion…");
        $("progress").removeAttribute("value");$("progress").hidden=false;
        try{
          const file=await converted(blob,target);offerDownload(file,target);status("Export ready.");
        }catch(e){
          offerDownload(blob,ext);
          status(target.toUpperCase()+" conversion failed. The original "+ext.toUpperCase()+" is available instead.");
          $("hint").textContent="Try the conversion again on a stable connection or export using Automatic.";
          console.warn(e.message);
        }
      }finally{pack=null;controls();$("progress").hidden=true;}
    };
    rec.onerror=()=>{p.failure="The browser’s encoder stopped. Try a shorter clip.";finishExport(true);};
    await Promise.all([seekTo(video,a),cueMusic(0)]);draw();
    g.monitor.gain.value=0;
    rec.start(250);p.started=true;p.recordedAt=performance.now();
    p.watch=setTimeout(()=>{p.failure="The media stopped advancing. Keep this tab visible and try again.";finishExport(true);},Math.max(12000,(duration/mainSpeed()+8+ranges.length*3)*1000));
    controls();status("Exporting… leave this tab open.");
    await Promise.all([video.play(),playMusic(0)]);
  }catch(e){
    if(p&&p.rec.state!=="inactive"){p.failure="Export could not start: "+e.message;finishExport(true);}
    else{if(g)g.monitor.gain.value=1;stream?.getVideoTracks().forEach(t=>t.stop());pack=null;controls();$("progress").hidden=true;status("Export could not start: "+e.message);}
  }
}
$("outputType").addEventListener("change",()=>{setupFormats();controls();});
$("format").addEventListener("change",formatHint);
for(const id of ["clipRate","musicRate","musicDelay"])$(id).addEventListener("change",()=>{stopPreview();applyRates();controls();});
function joinedWave(buffers){
  const frames=buffers.reduce((v,b)=>v+b.length,0),rate=buffers[0].sampleRate,ch=Math.min(2,Math.max(...buffers.map(b=>b.numberOfChannels)));
  if(frames/rate>1200)throw new Error("Join up to 20 minutes in this browser version.");
  const buffer=new ArrayBuffer(44+frames*ch*2),dv=new DataView(buffer);
  const tag=(n,t)=>[...t].forEach((q,i)=>dv.setUint8(n+i,q.charCodeAt(0)));
  const u32=(n,v)=>dv.setUint32(n,v,true),u16=(n,v)=>dv.setUint16(n,v,true);
  tag(0,"RIFF");u32(4,buffer.byteLength-8);tag(8,"WAVE");tag(12,"fmt ");u32(16,16);u16(20,1);u16(22,ch);u32(24,rate);u32(28,rate*ch*2);u16(32,ch*2);u16(34,16);tag(36,"data");u32(40,buffer.byteLength-44);
  const pcm=new Int16Array(buffer,44);let k=0;
  for(const b of buffers){
    const channels=Array.from({length:ch},(_,i)=>b.getChannelData(Math.min(b.numberOfChannels-1,i)));
    for(let i=0;i<b.length;i++)for(let j=0;j<ch;j++)pcm[k++]=Math.round(clamp(channels[j][i],-1,1)*32767);
  }
  return new Blob([buffer],{type:"audio/wav"});
}
async function appendAudio(items){
  if(!ready||!audioOnly||pack||loading||!items.length)return;
  stopPreview();loading=true;controls();status("Joining audio…");
  try{
    const g=audio(),first=await (await fetch(clipURL)).arrayBuffer();
    const bytes=[first,...await Promise.all(items.map(it=>typeof it==="string"?fetch(it).then(r=>r.arrayBuffer()):it.arrayBuffer()))];
    const buffers=[];
    for(const b of bytes)buffers.push(await g.ac.decodeAudioData(b));
    let edge=0;
    const boundaries=buffers.slice(0,-1).map(b=>{edge+=b.duration;return Math.round(edge*100)/100;});
    const previous={start:n("start"),end:n("end"),extend:Math.abs(n("end")-video.duration)<.03,cuts,omissions,captions,undo,boundaries};
    const blob=joinedWave(buffers);
    await loadClip(URL.createObjectURL(blob),(clipName.replace(/\.[^.]+$/,"")+"-joined.wav"),previous);
    if(ready){
      const backup=$("saveJoined");backup.href=clipURL;backup.download=clipName;backup.hidden=false;
      status(items.length+" audio clip"+(items.length===1?"":"s")+" joined at the end. Download the joined source WAV if you want to reopen this project.");
    }
  }catch(e){status("Could not join that audio: "+e.message);}
  finally{loading=false;$("appendFile").value="";controls();}
}
$("appendFile").addEventListener("change",e=>appendAudio([...e.target.files]));
$("joinDemo").addEventListener("click",()=>appendAudio(["demo-audio.wav"]));
$("ratio").addEventListener("change",updateRatio);
$("fit").addEventListener("change",()=>{draw();controls();});
$("seek").addEventListener("input",()=>{stopPreview();video.currentTime=n("seek");});
$("play").addEventListener("click",preview);
const track=$("track");
const trackTime=x=>{
  const bounds=track.getBoundingClientRect();
  return clamp((x-bounds.left)/bounds.width,0,1)*video.duration;
};
function dragTrim(id,val){
  if(!ready||pack)return;
  const max=Math.floor(video.duration*100)/100;
  const a=n("start"),b=n("end");
  const isLeft=id==="leftGrip";
  const limit=isLeft?(Number.isFinite(b)?clamp(b,.12,max):max):(Number.isFinite(a)?clamp(a,0,max-.12):0);
  const t=isLeft?clamp(val,0,limit-.12):clamp(val,limit+.12,max);
  $(isLeft?"start":"end").value=f(t);
  video.currentTime=clamp(t,0,Math.max(0,video.duration-.02));
  controls();
}
for(const id of gripIds){
  const grip=$(id);
  grip.addEventListener("pointerdown",e=>{
    if(!ready||pack||e.button!==0)return;
    e.preventDefault();e.stopPropagation();grip.focus();stopPreview();grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener("pointermove",e=>{if(grip.hasPointerCapture(e.pointerId))dragTrim(id,trackTime(e.clientX));});
  grip.addEventListener("keydown",e=>{
    const dirs={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1};
    if(!(e.key in dirs)&&e.key!=="Home"&&e.key!=="End")return;
    e.preventDefault();stopPreview();
    const here=n(id==="leftGrip"?"start":"end");
    dragTrim(id,e.key==="Home"?0:e.key==="End"?video.duration:here+dirs[e.key]*(e.shiftKey?1:.1));
  });
}
track.addEventListener("pointerdown",e=>{
  if(!ready||pack||e.button!==0||e.target.closest(".grip"))return;
  stopPreview();track.setPointerCapture(e.pointerId);video.currentTime=trackTime(e.clientX);
});
track.addEventListener("pointermove",e=>{if(track.hasPointerCapture(e.pointerId))video.currentTime=trackTime(e.clientX);});
$("start").addEventListener("input",inputRange);$("end").addEventListener("input",inputRange);
$("markStart").addEventListener("click",()=>{$("start").value=f(Math.floor(video.currentTime*100)/100);inputRange();});
$("markEnd").addEventListener("click",()=>{$("end").value=f(Math.floor(video.currentTime*100)/100);inputRange();});
$("addCaption").addEventListener("click",()=>{
  const a=n("capStart"),b=n("capEnd"),text=$("caption").value.trim();
  if(!ready||audioOnly||!ClipCore.caption({text,start:a,end:b},video.duration)){status("Add text and choose a caption range of at least 0.12 seconds within a video.");return;}
  if(captions.length>=300){status("Caption limit reached.");return;}
  captions.push({a,b,text});$("caption").value="";renderCaptions();draw();status("Caption added.");
});
$("musicFile").addEventListener("change",async e=>{
  const file=e.target.files[0];if(!file||pack)return;
  e.target.value="";stopPreview();revoke(musicURL);musicURL=URL.createObjectURL(file);
  const selected=musicURL;$("musicName").textContent="Loading "+file.name+"…";
  try{const pending=mediaReady(music);music.src=selected;music.load();await pending;
    if(musicURL===selected){$("musicName").textContent=file.name+" · "+f(music.duration)+" sec";$("removeMusic").hidden=false;}
  }catch{if(musicURL===selected){revoke(musicURL);musicURL=null;music.removeAttribute("src");music.load();$("musicName").textContent="Can’t read that audio. Try MP3 or WAV.";$("removeMusic").hidden=true;}}
});
function clearOverlay(){
  revoke(musicURL);musicURL=null;music.removeAttribute("src");music.load();
  $("musicFile").value="";$("musicName").textContent="Optional. Add a separate instrumental or voice file.";$("removeMusic").hidden=true;
}
$("removeMusic").addEventListener("click",()=>{stopPreview();clearOverlay();});
$("clipVolume").addEventListener("input",levels);$("musicVolume").addEventListener("input",levels);
video.addEventListener("seeked",()=>{draw();sync();});
video.addEventListener("ended",()=>{if(pack)nextPart(pack,true);else if(previewRun)nextPart(previewRun,false);});
$("splitHere").addEventListener("click",()=>{
  const t=Math.round(video.currentTime*100)/100, part=portions().find(p=>!p.skip&&t>p.a+.11&&t<p.b-.11);
  if(!part){status("Move the playhead inside a kept section before splitting.");return;}
  stopPreview();remember();cuts.push(t);controls();drawSections();status("Split added. You can remove either section.");
});
$("undoCut").addEventListener("click",()=>{
  const edit=undo.pop();if(!edit)return;stopPreview();({cuts,omissions}=edit);controls();drawSections();status("Last section edit undone.");
});
$("export").addEventListener("click",render);
$("cancelExport").onclick=()=>{if(pack?.started&&!pack.closing){pack.failure="Export cancelled. Your edits are unchanged.";finishExport(true);controls();}};
setupFormats();updateRatio();controls();requestAnimationFrame(tick);
