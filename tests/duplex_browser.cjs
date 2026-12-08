const assert=require('node:assert/strict'),fs=require('node:fs'),{chromium}=require('playwright-core');
const source=fs.readFileSync('src/duplex.user.js','utf8').replaceAll('PROJECT_REF','abcdefghijklmnopqrst').replace('PUBLISHABLE_KEY','sb_publishable_test').replace('PRIVATE_PAIRING_TOKEN','a'.repeat(64)).replace('DEVICE_UUID','11111111-1111-4111-8111-111111111111').replace('WAKE_TOPIC','iphone-v06-'+ 'a'.repeat(32));
const url='https://example.org/';
const fallback=process.env.BRIDGE_TEST_FALLBACK==='1';
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const p=await browser.newPage({viewport:{width:430,height:932},isMobile:true,hasTouch:true});
 await p.route('**/*',r=>r.request().url()===url?r.fulfill({contentType:'text/html',body:'<!doctype html><title>Public listing</title><main><h1>Public project</h1><form><label for="website">Project website</label><input id="website" name="website" type="url"><button>Submit</button></form></main>'}):r.abort());
 await p.goto(url);
 await p.evaluate(fallback=>{
  const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const r=attach.call(this,o);window.bridgeRoot=r;return r;};
  window.mock={session:null,rows:[],requests:0,submits:0,frames:[],ws:null};
  document.addEventListener('submit',e=>{e.preventDefault();mock.submits++;});
  window.WebSocket=class{constructor(){this.readyState=0;mock.ws=this;if(!fallback)setTimeout(()=>{this.readyState=1;this.onopen?.();},10);}send(raw){const m=JSON.parse(raw);mock.frames.push(m);if(m.event==='phx_join')setTimeout(()=>this.onmessage?.({data:JSON.stringify({topic:m.topic,event:'phx_reply',ref:'join',payload:{status:'ok'}})}),10);}close(){this.readyState=3;this.onclose?.();}};
  window.GM={xmlHttpRequest:async req=>{mock.requests++;const u=new URL(req.url),b=req.data?JSON.parse(req.data):null,reply=data=>({status:200,responseText:JSON.stringify(data)});
   if(u.pathname.endsWith('safari_sessions_v06')){if(req.method==='POST'){mock.session={...b,state:'active',expires_at:new Date(Date.now()+600000).toISOString()};return reply([mock.session]);}if(mock.session?.state!=='active')return reply([]);Object.assign(mock.session,b);return reply([{id:mock.session.id}]);}
   if(req.method==='GET')return reply(mock.rows.filter(r=>r.result===null&&Date.parse(r.expires_at)>Date.now()));
   const id=u.searchParams.get('id').slice(3),row=mock.rows.find(r=>r.id===id);if(!row)return reply([]);Object.assign(row,b);return reply([{id}]);
  }};
 },fallback);
 await p.addScriptTag({content:source});
 const tap=async t=>{const r=await p.evaluate(t=>{const b=[...bridgeRoot.querySelectorAll('button')].find(b=>b.textContent===t);if(!b||b.hidden||b.disabled)throw Error('button unavailable: '+t);const x=b.getBoundingClientRect();return {x:x.x+x.width/2,y:x.y+x.height/2};},t);await p.touchscreen.tap(r.x,r.y);};
 const queue=async(action,payload={})=>p.evaluate(({action,payload})=>{const r={id:crypto.randomUUID(),session_id:mock.session.id,action,target:location.href,payload,result:null,expires_at:new Date(Date.now()+120000).toISOString()};mock.rows.push(r);mock.ws?.onmessage?.({data:JSON.stringify({topic:'realtime:iphone-v06-'+'a'.repeat(32),event:'broadcast',payload:{event:'wake',payload:{untrusted:'ignored'}}})});return r.id;},{action,payload});
 assert.equal(await p.evaluate(()=>mock.requests),0);
 await tap('Connect & allow public reads');await p.waitForFunction(()=>mock.session);if(!fallback)await p.waitForFunction(()=>mock.frames.some(x=>x.event==='phx_join'));
 const title=await queue('read_title');await p.waitForFunction(id=>mock.rows.find(x=>x.id===id)?.result?.title==='Public listing',title);
 if(!fallback)assert.ok(await p.evaluate(()=>mock.frames.some(x=>x.payload?.event==='receipt')));else await p.waitForFunction(()=>mock.ws?.readyState===3);
 console.log(fallback?'PASS automatic read over HTTPS with stuck socket':'PASS automatic read after local consent; WebSocket wake and receipt signals');
 const fill=await queue('fill_field',{form:0,field:0,label:'Project website',type:'url',text:'https://example.org/about/'});
 await p.waitForFunction(()=>bridgeRoot.textContent.includes('Review fill_field'));
 assert.equal(await p.locator('#website').inputValue(),'');
 await tap('Approve exact action');await p.waitForFunction(id=>mock.rows.find(x=>x.id===id)?.outcome?.status==='inserted_locally',fill);
 assert.equal(await p.locator('#website').inputValue(),'https://example.org/about/');assert.equal(await p.evaluate(()=>mock.submits),0);
 console.log('PASS write requires trusted tap; separate outcome; no submission');
 await p.evaluate(()=>{document.getElementById('website').value='';});
 const stale=await queue('fill_field',{form:0,field:0,label:'Project website',type:'url',text:'https://example.org/about/'});
 await p.evaluate(id=>{mock.rows.find(x=>x.id===id).expires_at=new Date(Date.now()+7000).toISOString();},stale);
 await p.waitForFunction(()=>bridgeRoot.textContent.includes('Review fill_field'));
 const next=await queue('read_title');await p.waitForFunction(id=>mock.rows.find(x=>x.id===id)?.result?.title==='Public listing',next,{timeout:20000});
 assert.equal(await p.locator('#website').inputValue(),'');console.log('PASS expired pending action does not block next read');
 await tap('Disconnect');await p.waitForFunction(()=>mock.session.state==='closed');const n=await p.evaluate(()=>mock.requests);await p.waitForTimeout(3000);assert.equal(await p.evaluate(()=>mock.requests),n);
 console.log('PASS disconnect stops session traffic');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
