"use strict";
const ClipCore = (() => {
  const aspect={wide:"16:9",tall:"9:16",square:"1:1"};
  const ratios=Object.fromEntries(Object.entries(aspect).map(([key,v])=>[v,key]));
  const timeOK=(x,d)=>Number.isFinite(x)&&x>=0&&x<=d+.002;
  const span=(a,b,d)=>timeOK(a,d)&&timeOK(b,d)&&b-a>=.12;
  const caption=(x,d)=>typeof x?.text==="string"&&x.text.trim().length>0&&x.text.length<=180&&span(x.start,x.end,d)&&["top","bottom",undefined].includes(x.position);
  const makeCaption=(x)=>({a:x.start,b:x.end,text:x.text.trim(),position:x.position||"bottom"});
  function readPlan(json,d) {
    if(json?.schema!=="cliproom-edit-plan/v1"||!Array.isArray(json.commands)||json.commands.length<1||json.commands.length>30) throw Error("This is not a supported NTK Cliproom edit plan.");
    const clean=json.commands.map((c,i)=>{
      if(c?.op==="set_aspect"&&Object.hasOwn(ratios,c.value))return {op:c.op,value:c.value};
      if(c?.op==="trim"&&span(c.start,c.end,d))return {op:c.op,start:c.start,end:c.end};
      if(c?.op==="set_caption"&&caption(c,d))return {op:c.op,text:c.text.trim(),start:c.start,end:c.end,position:c.position||"bottom"};
      throw Error("Command "+(i+1)+" is unsupported or outside the current clip.");
    });
    return {title:typeof json.title==="string"&&json.title.trim()?json.title.trim().slice(0,100):"Proposed edit",commands:clean};
  }
  function stamp(s){
    if(!/^\d{1,3}:\d{2}(?::\d{2})?[.,]\d{3}$/.test(s))return NaN;
    return s.replace(",",".").split(":").reduce((n,t)=>n*60+Number(t),0);
  }
  function parseSub(s,d) {
    const result=[];
    for(const block of s.replace(/^\uFEFF/,"").replace(/\r/g,"").split(/\n[\t ]*\n/)){
      const lines=block.split("\n"), i=lines.findIndex(l=>l.includes("-->"));
      if(i<0)continue;
      const [a,b]=lines[i].trim().split(/\s*-->\s*/);const start=stamp(a),end=Math.min(stamp((b||"").split(/\s+/)[0]),d);
      const t=lines.slice(i+1).join("\n").replace(/<[^>]{1,80}>/g,"").trim().slice(0,180);
      if(caption({text:t,start,end},d))result.push({a:start,b:end,text:t,position:"bottom"});
      if(result.length>=300)break;
    }
    return result;
  }
  return {aspect,ratios,timeOK,span,caption,makeCaption,readPlan,parseSub};
})();
if(typeof module!=="undefined")module.exports=ClipCore;
