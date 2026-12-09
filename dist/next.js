"use strict";
const CORE=ClipCore;
let pendingPlan=null, beforePlan=null, pendingProject=null;
const styleInputs=["fit","clipVolume","musicVolume","clipRate","musicRate","musicDelay","outputType","format"];
const projectState=()=>({
  schema:"cliproom-project/v1",title:$("projectTitle").value.trim()||"Untitled edit",
  sourceName:clipName,duration:video.duration,aspect:CORE.aspect[$("ratio").value],
  trim:{start:n("start"),end:n("end")},cuts:[...cuts],omissions:omissions.map(x=>[...x]),
  captions:captions.map(c=>({text:c.text,start:c.a,end:c.b,position:c.position||"bottom"})),
  settings:Object.fromEntries(styleInputs.map(id=>[id,$(id).value])),
  separateOverlay:!!musicURL
});
function clearPlan(){
  pendingPlan=null;$("reviewPlan").hidden=true;
  $("planList").replaceChildren();
}
function paintEdit(){
  updateRatio();inputRange();renderCaptions();applyRates();levels();draw();
}
function fetchEdit(x,reason){
  const d=video.duration;
  if(reason==="open"&&(x.sourceName!==clipName||!Number.isFinite(x.duration)||Math.abs(d-x.duration)>.08))throw Error("Choose the original file: "+String(x.sourceName||"matching video").slice(0,200));
  const unsplit=Array.isArray(x?.cuts)&&x.cuts.length<=400&&x.cuts.every(t=>CORE.timeOK(t,d));
  const omitted=Array.isArray(x?.omissions)&&x.omissions.length<=400&&x.omissions.every(t=>Array.isArray(t)&&t.length===2&&CORE.span(t[0],t[1],d));
  if(x?.schema!=="cliproom-project/v1"||!CORE.span(x.trim?.start,x.trim?.end,d)||!Object.hasOwn(CORE.ratios,x.aspect)||!unsplit||!omitted||!Array.isArray(x.captions)||x.captions.length>300||!x.captions.every(c=>CORE.caption(c,d)))throw Error("This project has invalid trims, captions, or layout.");
  stopPreview();
  if(reason==="open"){undo=[];clearOverlay();}
  $("projectTitle").value=typeof x.title==="string"?x.title.slice(0,80):"Untitled edit";
  $("ratio").value=CORE.ratios[x.aspect];
  $("start").value=x.trim.start;$("end").value=x.trim.end;cuts=x.cuts.slice();omissions=x.omissions.map(z=>z.slice());
  captions=x.captions.map(CORE.makeCaption);
  if(x.settings&&typeof x.settings==="object"){
    for(const id of styleInputs.filter(k=>k!=="format")){
      const el=$(id),v=x.settings[id];if(typeof v!=="string")continue;
      if(el instanceof HTMLSelectElement){if([...el.options].some(o=>o.value===v))el.value=v;}
      else if(v.trim()&&Number.isFinite(Number(v)))el.value=id==="musicDelay"?clamp(Number(v),0,d):clamp(Number(v),0,1);
    }
    setupFormats();
    if([...$("format").options].some(o=>o.value===x.settings.format))$("format").value=x.settings.format;
    formatHint();
  }
  paintEdit();
}
function setMode(studio){
  $("guidedMode").setAttribute("aria-pressed",String(!studio));
  $("studioMode").setAttribute("aria-pressed",String(studio));
  $("guidedPane").hidden=studio;$("studioPane").hidden=!studio;
  $("inspectorTitle").textContent=studio?"Inspector":"Guided edit";
  $("modeChip").textContent=studio?"STUDIO":"GUIDED";
  for(const el of document.querySelectorAll("[data-studio-only]"))el.hidden=!studio;
}
setMode(false);
$("guidedMode").onclick=()=>setMode(false);$("studioMode").onclick=()=>setMode(true);
const templates=[
  {key:"reel",name:"Social reel",label:"Vertical · 9:16",ratio:"tall",fit:"cover"},
  {key:"film",name:"Wide story",label:"Landscape · 16:9",ratio:"wide",fit:"contain"},
  {key:"square",name:"Square post",label:"Square · 1:1",ratio:"square",fit:"cover"}
];
for(const t of templates){
  const b=document.createElement("button");b.type="button";b.className="tile";b.dataset.key=t.key;b.dataset.ratio=t.ratio;b.dataset.fit=t.fit;b.title=t.label;b.disabled=true;
  b.setAttribute("aria-pressed","false");b.innerHTML='<span class="tile-icon" aria-hidden="true"><i></i></span>';
  b.append(document.createTextNode(t.name));b.onclick=()=>{
    if(pack)return;
    $("ratio").value=t.ratio;$("fit").value=t.fit;updateRatio();
    for(const e of $("templates").children)e.setAttribute("aria-pressed",String(e===b));
    status(t.name+" layout applied.");
  };$("templates").append(b);
}
function afterSource(){
  clearPlan();beforePlan=null;$("undoPlan").hidden=true;
  if(!pendingProject||!ready)return;
  const next=pendingProject;
  try{fetchEdit(next,"open");pendingProject=null;status("Project reopened."+(next.separateOverlay?" Reattach your separate audio overlay in Studio.":""))}
  catch(e){status(e.message);}
}
async function importClip(file){
  if(!file||pack||loading)return;
  await loadSource(URL.createObjectURL(file),file.name);
}
async function loadSource(url,name) {
  clearPlan();beforePlan=null;$("undoPlan").hidden=true;
  await loadClip(url,name);
  afterSource();
}
$("source").onchange=e=>{const file=e.target.files[0];e.target.value="";return importClip(file);};
$("demo").onclick=()=>loadSource("demo.mp4","NTK Cliproom demo.mp4");
$("demoAudio").onclick=()=>loadSource("demo-audio.wav","NTK Cliproom audio demo.wav");
$("guideSource").onchange=e=>{const file=e.target.files[0];e.target.value="";return importClip(file);};

$("quickAdd").onclick=()=>{
  if(pack)return;
  const text=$("quickCaption").value.trim(), range=cut();if(!range){status("Choose a clip first.");return;}
  if(!text){status("Type the words you want to show first.");return;}
  if(audioOnly){status("On-screen captions need a video clip.");return;}
  if(captions.length>=300){status("Caption limit reached.");return;}
  const first=kept().find(([a,b])=>b-a>=.12);if(!first){status("Keep part of the clip first.");return;}
  const [a,b]=first;captions.push({text,a,b:Math.min(b,a+Math.max(.12,3*mainSpeed())),position:"bottom"});renderCaptions();draw();$("quickCaption").value="";status("Opening caption added.");
};
function asDownload(data,name){
  const u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);
}
$("saveProject").onclick=()=>{
  if(!ready||pack||!cut()){status("Choose a clip and set a valid trim first.");return;}
  const x=projectState();
  asDownload(x,(x.title.replace(/[^a-z0-9_-]+/gi,"-").slice(0,65)||"cliproom")+".cliproom.json");
  status("Project saved as an edit file. Keep your original media.");
};
async function picked(e){
  const file=e.target.files[0];e.target.value="";if(!file)return null;if(file.size>500000)throw Error("Choose a text file under 500 KB.");return await file.text();
}
$("openProject").onchange=async e=>{try{
  if(pack)return; const raw=await picked(e);if(raw===null)return;
  const x=JSON.parse(raw);
  if(x?.schema!=="cliproom-project/v1"||typeof x.sourceName!=="string"||x.sourceName.length>255||!Number.isFinite(x.duration)||x.duration<=0)throw Error("Choose a NTK Cliproom project JSON file.");
  pendingProject=null;
  if(ready&&clipName===x.sourceName&&Math.abs(video.duration-x.duration)<=.08){fetchEdit(x,"open");clearPlan();beforePlan=null;$("undoPlan").hidden=true;status("Project reopened."+(x.separateOverlay?" Reattach the audio overlay in Studio.":""));}
  else{pendingProject=x;status("Choose the project's original media: "+x.sourceName);}
}catch(err){status(err.message);}};
$("subFile").onchange=async e=>{try{
  if(pack)return;
  const raw=await picked(e);if(raw===null)return;
  if(!ready||audioOnly)throw Error("Choose a video before importing captions.");
  const parsed=CORE.parseSub(raw,video.duration);
  if(!parsed.length)throw Error("No usable captions found within this clip.");
  const available=Math.max(0,300-captions.length);if(!available)throw Error("Caption limit reached.");
  captions.push(...parsed.slice(0,available));renderCaptions();draw();status(Math.min(parsed.length,available)+" captions added.");
}catch(err){status(err.message);}};
$("planFile").onchange=async e=>{try{
  if(pack)return;clearPlan();
  const raw=await picked(e);if(raw===null)return;if(!ready)throw Error("Choose the project’s source clip before importing an AI plan.");
  const json=JSON.parse(raw);
  pendingPlan=CORE.readPlan(json,video.duration);
  if(audioOnly&&pendingPlan.commands.some(c=>c.op==="set_caption"||c.op==="set_aspect"))throw Error("Framing and captions need a video clip.");
  if(json.sourceName&&json.sourceName!==clipName)throw Error("This plan belongs to different source media.");
  $("planTitle").textContent=pendingPlan.title;
  for(const command of pendingPlan.commands){
    const li=document.createElement("li");
    li.textContent=command.op==="trim"?"Keep "+f(command.start)+"–"+f(command.end)+" seconds":command.op==="set_aspect"?"Set frame to "+command.value:"Add "+command.position+" caption: "+command.text;
    $("planList").append(li);
  }
  $("reviewPlan").hidden=false;status("AI edit plan ready for review. Nothing changed.");
}catch(err){clearPlan();status(err.message);}};
$("applyPlan").onclick=()=>{
  if(!pendingPlan||!ready||pack)return;
  const state=projectState(), plan=pendingPlan;
  if(state.captions.length+plan.commands.filter(x=>x.op==="set_caption").length>300){status("This plan exceeds 300 captions.");return;}
  stopPreview();
  beforePlan=state;
  for(const c of plan.commands){
    if(c.op==="set_aspect")$("ratio").value=CORE.ratios[c.value];
    else if(c.op==="trim"){$("start").value=c.start;$("end").value=c.end;}
    else captions.push(CORE.makeCaption(c));
  }
  clearPlan();paintEdit();$("undoPlan").hidden=false;status("Plan applied. Preview the changes before exporting.");
};
$("dismissPlan").onclick=()=>{clearPlan();status("Plan dismissed. No edits changed.");};
$("undoPlan").onclick=()=>{if(!beforePlan||pack)return;fetchEdit(beforePlan,"undo");beforePlan=null;$("undoPlan").hidden=true;status("Restored the edit from before the plan.");};
