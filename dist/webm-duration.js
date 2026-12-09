"use strict";
// MediaRecorder emits streaming WebM without a duration. Add it only to our
// own recordings with no seek table; rewriting an indexed file would shift offsets.
const ClipWebm=(()=>{
  const id=(b,p)=>read(b,p,true);
  const size=(b,p)=>read(b,p,false);
  function read(bytes,p,keepMarker){
    const first=bytes[p];if(!first)throw Error("Invalid EBML field");
    let width=1,mask=128;
    while(!(first&mask)){width++;mask>>=1}
    if(width>(keepMarker?4:8)||p+width>bytes.length)throw Error("Short EBML field");
    let value=BigInt(keepMarker?first:first&(mask-1));
    for(let i=1;i<width;i++)value=(value<<8n)|BigInt(bytes[p+i]);
    const unknown=!keepMarker&&value===(1n<<BigInt(width*7))-1n;
    if(!unknown&&value>BigInt(Number.MAX_SAFE_INTEGER))throw Error("Large EBML field");
    return {width,value:unknown?null:Number(value)};
  }
  function encode(val,min=1){
    let w=min;while(BigInt(val)>=(1n<<BigInt(7*w))-1n)w++;
    let n=BigInt(val)|(1n<<BigInt(7*w));const b=new Uint8Array(w);
    for(let i=w-1;i>=0;i--){b[i]=Number(n&255n);n>>=8n}
    return b;
  }
  function scan(b,start,end){
    const blocks=[];
    for(let p=start;p<end;){
      const ident=id(b,p),field=p+ident.width,len=size(b,field),data=field+len.width;
      const next=len.value===null?end:data+len.value;
      if(next>end)throw Error("Truncated EBML block");
      blocks.push({tag:ident.value,p,field,data,next,len});p=next;
    }
    return blocks;
  }
  async function fix(blob,seconds){
    if(!Number.isFinite(seconds)||seconds<=0)return blob;
    try{
      // Track headers are at the front; avoid duplicating the entire recording in memory.
      const prefix=new Uint8Array(await blob.slice(0,1024*1024).arrayBuffer());
      const header=id(prefix,0);if(header.value!==0x1a45dfa3)return blob;
      const hs=size(prefix,header.width);if(hs.value===null)return blob;
      const p=header.width+hs.width+hs.value;
      const sid=id(prefix,p);if(sid.value!==0x18538067)return blob;
      const segField=p+sid.width, segSize=size(prefix,segField), segData=segField+segSize.width;
      const end=segSize.value===null?blob.size:segData+segSize.value;
      let info;
      for(let j=segData;j<Math.min(end,prefix.length);){
        const x=id(prefix,j),field=j+x.width,l=size(prefix,field),data=field+l.width,next=data+(l.value??0);
        if(x.value===0x114d9b74||x.value===0x1c53bb6b||x.value===0x1f43b675)break;
        if(l.value===null||next>end||next>prefix.length)break;
        if(x.value===0x1549a966){info={field,l,data,next};break;} j=next;
      }
      if(!info)return blob;
      const blocks=scan(prefix,info.data,info.next);
      if(blocks.some(b=>b.tag===0x4489))return blob;
      const scale=blocks.find(b=>b.tag===0x2ad7b1);
      let units=1000000;
      if(scale){units=0;for(let i=scale.data;i<scale.next;i++)units=units*256+prefix[i];}
      if(!Number.isSafeInteger(units)||units<=0)return blob;
      const payload=new Uint8Array([0x44,0x89,0x88,0,0,0,0,0,0,0,0]);
      new DataView(payload.buffer).setFloat64(3,seconds*1e9/units);
      const newSize=encode(info.l.value+payload.length,info.l.width);
      const delta=payload.length+newSize.length-info.l.width;
      const head=segSize.value===null?[blob.slice(0,info.field)]:[blob.slice(0,segField),encode(segSize.value+delta,segSize.width),blob.slice(segData,info.field)];
      return new Blob([...head,newSize,blob.slice(info.data,info.next),payload,blob.slice(info.next)],{type:blob.type});
    }catch{return blob;}
  }
  return {fix};
})();
if(typeof module!=="undefined")module.exports=ClipWebm;
