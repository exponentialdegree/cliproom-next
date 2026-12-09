'use strict';
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname,"..");
const read = n => fs.readFileSync(path.join(root,n),"utf8");
const config = JSON.parse(read("src-tauri/tauri.conf.json"));
test("desktop uses local assets, no dev server, and no privileged permissions", () => {
  assert.equal(config.build.frontendDist,"../dist");
  assert.equal(config.build.devUrl,undefined);
  assert.equal(config.app.withGlobalTauri,false);
  assert.equal(config.app.windows[0].useHttpsScheme,true);
  assert.equal(config.app.windows[0].devtools,false);
  assert.deepEqual(config.app.security.capabilities,["main-local"]);
  const cap=JSON.parse(read("src-tauri/capabilities/main-local.json"));
  assert.equal(cap.local,true);
  assert.deepEqual(cap.windows,["main"]);
  assert.deepEqual(cap.permissions,[]);
  assert.equal(cap.remote,undefined);
  assert.ok(config.app.security.csp.includes("object-src 'none'"));
  assert.ok(config.app.security.csp.includes("worker-src 'self' blob:"));
  assert.ok(config.app.security.csp.includes("connect-src 'self' blob: https://cdn.jsdelivr.net;"));
  const index=read("dist/index.html");
  for(const match of index.matchAll(/(?:src|href)="([^#][^"]*?)"/g)){
    const href=match[1].split("?")[0];
    if(!href.startsWith("https:")) assert.ok(fs.existsSync(path.join(root,"dist",href)),href);
  }
  for(const name of ["demo.mp4","demo-audio.wav","convert-worker.js"])
    assert.ok(fs.existsSync(path.join(root,"dist",name)),name);
});
test("NSIS uses per-user setup and bundles offline WebView2 and MCP resources",()=>{
  assert.deepEqual(config.bundle.targets,["nsis"]);
  assert.equal(config.bundle.windows.nsis.installMode,"currentUser");
  assert.deepEqual(config.bundle.windows.webviewInstallMode,{type:"offlineInstaller",silent:true});
  assert.deepEqual(Object.values(config.bundle.resources).sort(),[
    "mcp-runtime/NODE-LICENSE.txt","mcp-runtime/dist/editor-core.js","mcp-runtime/mcp/server.mjs","mcp-runtime/node.exe"
  ]);
  for(const icon of config.bundle.icon) assert.ok(fs.statSync(path.join(root,"src-tauri",icon)).size>200);
  assert.ok(read("scripts/stage-windows-runtime.ps1").includes("NODE-LICENSE.txt"));
});
test("Windows workflow token is read-only; installer and checksum follow the smoke test",()=>{
  const f=read(".github/workflows/windows-desktop.yml");
  assert.match(f,/permissions:\s*contents: read/);
  assert.ok(f.includes("persist-credentials: false"));
  assert.ok(f.includes("windows-2022"));
  assert.ok(f.indexOf("test-windows-install.ps1")<f.indexOf("actions/upload-artifact@v4"));
  assert.doesNotMatch(f,/contents: write|gh release|pull_request_target/);
});
