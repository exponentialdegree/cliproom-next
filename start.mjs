import http from "node:http";
import {statSync,createReadStream} from "node:fs";
import {fileURLToPath} from "node:url";
const files={
  "/":["index.html","text/html; charset=utf-8"],"/index.html":["index.html","text/html; charset=utf-8"],
  "/style.css":["style.css","text/css"],"/next.css":["next.css","text/css"],"/studio-ui.css":["studio-ui.css","text/css"],"/shell.js":["shell.js","text/javascript"],
  "/webm-duration.js":["webm-duration.js","text/javascript"],"/app.js":["app.js","text/javascript"],"/editor-core.js":["editor-core.js","text/javascript"],
  "/next.js":["next.js","text/javascript"],"/convert-worker.js":["convert-worker.js","text/javascript"],
  "/demo.mp4":["demo.mp4","video/mp4"],"/demo-audio.wav":["demo-audio.wav","audio/wav"]
};
const port=Number(process.env.CLIPROOM_PORT || 4173);
if(!Number.isInteger(port)||port<1||port>65535)throw Error("CLIPROOM_PORT must be between 1 and 65535.");
http.createServer((req,res)=>{
  if(!["GET","HEAD"].includes(req.method)){res.writeHead(405,{Allow:"GET, HEAD"}).end();return;}
  const key=(req.url||"").split("?")[0];
  if(!Object.hasOwn(files,key)){res.writeHead(404).end("Not found");return;}
  const [file,type]=files[key],src=fileURLToPath(new URL("./dist/"+file,import.meta.url));
  const {size}=statSync(src);let start=0,end=size-1,status=200;
  const headers={"Content-Type":type,"Accept-Ranges":"bytes","X-Content-Type-Options":"nosniff","Cache-Control":"no-store"};
  if(req.headers.range){
    const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if(!m||(!m[1]&&!m[2])){res.writeHead(416,{"Content-Range":"bytes */"+size}).end();return;}
    if(!m[1])start=Math.max(0,size-Number(m[2]));else{start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]));}
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end){res.writeHead(416,{"Content-Range":"bytes */"+size}).end();return;}
    status=206;headers["Content-Range"]=`bytes ${start}-${end}/${size}`;
  }
  headers["Content-Length"]=end-start+1;res.writeHead(status,headers);
  if(req.method==="HEAD"){res.end();return;}
  const stream=createReadStream(src,{start,end});res.on("close",()=>stream.destroy());stream.on("error",()=>res.destroy());stream.pipe(res);
}).listen(port,"127.0.0.1",()=>console.log("NTK Cliproom: http://127.0.0.1:"+port+"/ (Ctrl+C to close)"));
