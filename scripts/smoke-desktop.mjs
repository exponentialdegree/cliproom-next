// Windows CI. Exercises the installed WebView2 app, not the web server.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";
const [profile, out] = process.argv.slice(2);
if (!profile || !out) throw new Error("usage: node scripts/smoke-desktop.mjs WEBVIEW_PROFILE DOWNLOAD_DIR");
async function until(fn, description, timeout=30_000) {
  const end=Date.now()+timeout;
  do { try { const x=await fn(); if(x) return x; } catch {} await pause(200); } while(Date.now()<end);
  throw new Error("Timed out: "+description);
}
async function find(root, name, depth=4) {
  for (const ent of await fs.readdir(root,{withFileTypes:true})) {
    const p=path.join(root,ent.name);
    if (ent.isFile() && ent.name===name) return p;
    if (ent.isDirectory() && depth>0) {
      const x=await find(p,name,depth-1); if(x) return x;
    }
  }
}
const portFile=await until(()=>find(profile,"DevToolsActivePort"),"WebView devtools endpoint");
const [portLine]=(await fs.readFile(portFile,"utf8")).split(/\r?\n/);
const port=Number(portLine);
assert.ok(Number.isInteger(port)&&port>0&&port<65536);
const target=await until(async()=>{
  const r=await fetch("http://127.0.0.1:"+port+"/json/list");
  const list=await r.json();
  return list.find(x=>x.type==="page"&&x.url.startsWith("https://tauri.localhost"));
},"the installed Cliproom window");
const ws=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res,rej)=>{
  const timer=setTimeout(()=>rej(new Error("WebView debug socket did not open.")),10_000);
  ws.addEventListener("open",()=>{clearTimeout(timer);res();},{once:true});
  ws.addEventListener("error",()=>{clearTimeout(timer);rej(new Error("Could not connect to the smoke-test WebView."));},{once:true});
});
let id=0;
const pending=new Map();
ws.addEventListener("message",e=>{
  const msg=JSON.parse(e.data);
  const i=pending.get(msg.id);
  if(!i) return;
  clearTimeout(i.timer); pending.delete(msg.id);
  if(msg.error) i.reject(new Error(msg.error.message));
  else i.resolve(msg.result);
});
function send(method, params={}) {
  return new Promise((resolve,reject)=>{
    const key=++id;
    const timer=setTimeout(()=>{pending.delete(key);reject(new Error(method+" timed out"));},15_000);
    pending.set(key,{resolve,reject,timer});
    ws.send(JSON.stringify({id:key,method,params}));
  });
}
async function evaluate(expression) {
  const r=await send("Runtime.evaluate",{expression,userGesture:true,returnByValue:true,awaitPromise:true});
  if(r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
  return r.result.value;
}
try {
  await fs.mkdir(out,{recursive:true});
  try { await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:out}); }
  catch { await send("Page.setDownloadBehavior",{behavior:"allow",downloadPath:out}); }
  await until(()=>evaluate('document.querySelector("#guidedMode")?.getAttribute("aria-pressed")==="true" && !!document.querySelector("#templates button")'),"editor JavaScript and Guided mode");
  assert.equal(await evaluate("isSecureContext"),true);
  assert.equal(await evaluate("document.title.startsWith('NTK Cliproom')"),true);
  await evaluate('document.querySelector("#demo").click(); true');
  await until(()=>evaluate('document.querySelector("#status").textContent.includes("Clip ready")'),"bundled demo video to decode");
  await evaluate('document.querySelector("#templates [data-key=reel]").click(); document.querySelector("#settingsNav").click(); true');
  await until(()=>evaluate('!document.querySelector("#settings").hidden'),"Settings navigation");
  await evaluate('document.querySelector("#format").value="webm"; document.querySelector("#format").dispatchEvent(new Event("change")); document.querySelector("#editNav").click(); true');
  await until(()=>evaluate('!document.querySelector("#edit").hidden && document.querySelector("#outSize").textContent.includes("720 × 1280")'),"vertical preset and returning to editor");
  await evaluate(`(() => {
    const end=document.querySelector("#end");
    end.value="1.2"; end.dispatchEvent(new Event("input",{bubbles:true}));
    document.querySelector("#export").click();
    return true;
  })()`);
  await until(()=>evaluate('document.querySelector("#status").textContent.includes("Export ready.") && !document.querySelector("#download").hidden'),"real WebM export");
  const expected=await evaluate('document.querySelector("#download").download');
  assert.match(expected,/\.webm$/);
  await evaluate('document.querySelector("#download").click(); true');
  const bytes=await until(async()=>{
    const file=await fs.readFile(path.join(out,expected));
    return file.length>1024&&file;
  },"WebM written by the installed window");
  assert.equal(bytes.subarray(0,4).toString("hex"),"1a45dfa3","WebM must have an EBML header");
  console.log("Verified installed editor, bundled demo decode, vertical layout, Settings, and a downloaded WebM.");
} finally {
  ws.close();
}
