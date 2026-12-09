import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, writeFile, readFile, readdir, mkdir, rm, symlink, lstat} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline';
import {test} from 'node:test';

const toolName='cliproom_create_edit_plan';
const envBase={...process.env};
delete envBase.CLIPROOM_PROJECT_FILE;
delete envBase.CLIPROOM_PLAN_DIR;
async function setup(t,{project,dir}={}) {
  const child=spawn(process.execPath,[fileURLToPath(new URL('./server.mjs',import.meta.url))],{
     env:{...envBase,...(project?{CLIPROOM_PROJECT_FILE:project}:{}),...(dir?{CLIPROOM_PLAN_DIR:dir}:{})},
     stdio:['pipe','pipe','pipe']
  });
  const rl=createInterface({input:child.stdout});
  let id=0;
  async function call(method,params={}) {
    const wait=once(rl,'line');
    const expected=++id;
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:expected,method,params})+'\n');
    const [line]=await wait;
    const msg=JSON.parse(line);
    assert.equal(msg.id,expected);
    return msg;
  }
  t.after(()=>{child.stdin.end();});
  return {call,child,notify:(method)=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',method})+'\n')};
}
test('legacy MCP handshake, tools/list, preview, bounded write, and rejection paths',async t=>{
  const base=await mkdtemp(path.join(os.tmpdir(),'cliproom-mcp-test-'));
  t.after(()=>rm(base,{recursive:true,force:true}));
  const dir=path.join(base,'plans'), project=path.join(base,'project.json');
  await mkdir(dir);
  const original=JSON.stringify({schema:'cliproom-project/v1',title:'Demo',duration:12,sourceName:'test source',sourcePath:'/private/sentinel.mp4',aspect:'16:9',trim:{start:0,end:12}});
  await writeFile(project,original);
  const {call,notify}=await setup(t,{project,dir});
  assert.equal((await call('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'test',version:'1'}})).result.protocolVersion,'2025-06-18');
  notify('notifications/initialized');
  assert.equal((await call('tools/list')).result.tools.length,2);
  const data = async (name,args={}) => (await call('tools/call',{name,arguments:args})).result;
  assert.equal(JSON.parse((await data('cliproom_read_project')).content[0].text).project.duration,12);
  assert.doesNotMatch((await data('cliproom_read_project')).content[0].text,/private|sourceName/);
  assert.equal((await data('cliproom_read_project',{path:project})).isError,true);
  const args={title:'Social cut',commands:[{op:'set_aspect',value:'9:16'},{op:'trim',start:0,end:5},{op:'set_caption',text:'Demo title',start:0,end:3,position:'bottom'}]};
  assert.equal(JSON.parse((await data(toolName,args)).content[0].text).plan.schema,'cliproom-edit-plan/v1');
  assert.deepEqual(await readdir(dir),[]);
  assert.equal((await data(toolName,{...args,destination:'../bad.json',save:true})).isError,true);
  assert.equal((await data(toolName,{...args,commands:[{op:'trim',start:0,end:42}]})).isError,true);
  assert.equal((await data(toolName,{...args,commands:[{op:'exec',value:'a'}]})).isError,true);
  assert.equal((await data(toolName,{...args,commands:[{op:'set_aspect',value:'4:5'}]})).isError,true);
  assert.equal((await data(toolName,{...args,commands:[{op:'set_caption',text:'Demo',start:0,end:1,position:'center'}]})).isError,true);
  const a=JSON.parse((await data(toolName,{...args,save:true})).content[0].text);
  const b=JSON.parse((await data(toolName,{...args,save:true})).content[0].text);
  assert.notEqual(a.filename,b.filename);
  assert.deepEqual(JSON.parse(await readFile(path.join(dir,a.filename),'utf8')),a.plan);
  assert.equal((await readFile(project,'utf8')),original);
  assert.equal((await readdir(dir)).length,2);
  if(process.platform!=='win32') assert.equal((await lstat(path.join(dir,a.filename))).mode & 0o777,0o600);
});
test('rejects a configured symlink', {skip:process.platform==='win32'}, async t=>{
  const base=await mkdtemp(path.join(os.tmpdir(),'cliproom-mcp-symlink-'));
  t.after(()=>rm(base,{recursive:true,force:true}));
  const project=path.join(base,'project.json');
  await writeFile(project,'{}');
  const target=path.join(base,'shortcut.json');
  await symlink(project,target);
  const {child}=await setup(t,{project:target});
  const [status]=await once(child,'close');
  assert.equal(status,2);
});
