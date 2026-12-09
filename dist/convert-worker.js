"use strict";
// The single-thread FFmpeg core runs inside this worker. User media stays in RAM.
const base="https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd";
const recipes={
  mp4:["-c:v","libx264","-preset","ultrafast","-crf","23","-pix_fmt","yuv420p","-c:a","aac","-b:a","128k","-movflags","+faststart"],
  mkv:["-map","0:v:0","-map","0:a:0?","-c","copy"],
  webm:["-c:v","libvpx","-deadline","realtime","-cpu-used","6","-b:v","2M","-c:a","libopus"],
  mp3:["-vn","-c:a","libmp3lame","-b:a","192k"],
  wav:["-vn","-c:a","pcm_s16le"],
  aac:["-vn","-c:a","aac","-b:a","160k","-f","adts"],
  ogg:["-vn","-c:a","copy","-f","ogg"]
};
let core;
self.onmessage=async({data:{source,format}})=>{
  const output="output."+format;
  try{
    if(!Object.hasOwn(recipes,format))throw new Error("This file format is not supported.");
    if(!core){
      self.postMessage({kind:"status",text:"Loading the converter… First use downloads about 31 MB."});
      const script=base+"/ffmpeg-core.js";
      importScripts(script);
      core=await self.createFFmpegCore({
        mainScriptUrlOrBlob:script+"#"+btoa(JSON.stringify({wasmURL:base+"/ffmpeg-core.wasm",workerURL:base+"/ffmpeg-core.worker.js"}))
      });
    }
    self.postMessage({kind:"status",text:"Converting to "+format.toUpperCase()+"… Keep this tab open."});
    let detail="";
    core.setLogger(({message})=>{if(/encoder|error|invalid|not found/i.test(message))detail=message;});
    core.FS.writeFile("input.media",new Uint8Array(source));
    core.exec("-i","input.media",...recipes[format],"-threads","1",output);
    const code=core.ret;
    core.reset();
    if(code)throw new Error("Converter could not create "+format.toUpperCase()+"."+(detail?" "+detail:""));
    const file=core.FS.readFile(output);
    if(!file.byteLength)throw new Error("The converter produced an empty file.");
    self.postMessage({kind:"done",file:file.buffer},[file.buffer]);
  }catch(error){
    self.postMessage({kind:"error",message:error?.message||"The converter did not start."});
  }finally{
    if(core)for(const name of ["input.media",output])try{core.FS.unlink(name);}catch{}
  }
};
