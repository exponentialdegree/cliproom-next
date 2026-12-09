const test=require("node:test"),assert=require("node:assert/strict");
const C=require("../dist/editor-core.js");
test("validates a local trim, aspect and caption as a plan",()=>{
  const plan=C.readPlan({schema:"cliproom-edit-plan/v1",commands:[{op:"set_aspect",value:"9:16"},{op:"trim",start:1,end:6},{op:"set_caption",text:"Hello Lagos",position:"top",start:1,end:4}]},8);
  assert.equal(plan.commands.length,3);assert.equal(plan.commands[2].position,"top");
});
test("rejects unsupported and out of range plan commands",()=>{
  for(const command of [{op:"execute",path:"C:/users"},{op:"trim",start:6,end:10},{op:"set_aspect",value:"4:5"},{op:"set_caption",text:"Hey",position:"center",start:1,end:4}]){
    assert.throws(()=>C.readPlan({schema:"cliproom-edit-plan/v1",commands:[command]},8));
  }
});
test("imports SRT and VTT as text, and excludes off-clip captions",()=>{
  assert.deepEqual(C.parseSub("1\r\n00:00:01,000 --> 00:00:03,000\r\n<b>Hi</b>\r\n\r\n2\r\n00:00:18,000 --> 00:00:20,000\r\nSkip",8),[{a:1,b:3,text:"Hi",position:"bottom"}]);
  assert.equal(C.parseSub("WEBVTT\n\n00:01.500 --> 00:03.000 align:center\nWelcome",8)[0].a,1.5);
});
