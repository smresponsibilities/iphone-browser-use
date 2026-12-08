// Actual Chromium UI test with a simulated Supabase relay. No external sites or secrets.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright-core');
const source = fs.readFileSync('src/safari-bridge.user.js','utf8')
  .replaceAll('PROJECT_REF','abcdefghijklmnopqrst')
  .replace('PUBLISHABLE_KEY','sb_publishable_test')
  .replace('PRIVATE_PAIRING_TOKEN','a'.repeat(64));
const target='https://example.org/';
const make=(action,payload={})=>({id:crypto.randomUUID(),action,target,payload,result:null,expires_at:new Date(Date.now()+120000).toISOString()});
const fill=()=>make('fill_field',{form:0,field:0,label:'Project website',type:'url',text:'https://example.org/about/'});
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    const page=await browser.newPage({viewport:{width:430,height:932},isMobile:true,hasTouch:true});
    await page.route('**/*',route=>route.request().url()===target?route.fulfill({contentType:'text/html',body:'<!doctype html><title>Public project listing</title><main><h1>List your project</h1><p>Submit your website for review.</p><form><label for="website">Project website</label><input id="website" name="website" type="url" maxlength="200"><button>Submit</button></form></main>'}):route.abort());
    await page.goto(target);
    await page.evaluate(()=>{
      window.mock={rows:[],gets:0,patches:0,submits:0,events:0,replaceOnPatch:false};
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(opts){const root=attach.call(this,opts);window.bridgeRoot=root;return root;};
      document.addEventListener('submit',e=>{e.preventDefault();mock.submits++;});
      document.addEventListener('input',()=>mock.events++);
      document.addEventListener('change',e=>{if(e.target.id==='website')mock.events++;});
      window.GM={xmlHttpRequest:async req=>{
        if(req.method==='GET'){mock.gets++;return {status:200,responseText:JSON.stringify(mock.rows.filter(r=>r.result===null))};}
        mock.patches++;
        const id=new URL(req.url).searchParams.get('id').slice(3),row=mock.rows.find(r=>r.id===id&&r.result===null);
        if(!row)return {status:200,responseText:'[]'};
        row.result=JSON.parse(req.data).result;
        if(mock.replaceOnPatch){const old=document.getElementById('website');old.replaceWith(old.cloneNode());}
        return {status:200,responseText:JSON.stringify([{id:row.id,result:row.result}])};
      }};
    });
    await page.addScriptTag({content:source});
    const queue=rows=>page.evaluate(rows=>{mock.rows=rows;},rows);
    const click=async text=>{
      const rect=await page.evaluate(text=>{const button=[...bridgeRoot.querySelectorAll('button')].find(b=>b.textContent===text);if(!button||button.disabled||button.hidden)throw Error('Unavailable button: '+text);const r=button.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};},text);
      await page.touchscreen.tap(rect.x,rect.y);
    };
    const waitText=async text=>page.waitForFunction(t=>bridgeRoot.textContent.includes(t),text);
    const count=()=>page.evaluate(()=>({patches:mock.patches,submits:mock.submits,events:mock.events,value:document.getElementById('website').value}));
    await queue([make('read_page')]);await click('Check for commands');await waitText('Submit your website for review.');
    await click('Cancel preview');assert.equal((await count()).patches,0);
    console.log('PASS public text preview and cancellation');
    await queue([make('inspect_fields')]);await click('Check for commands');await waitText('Project website');await click('Approve exact preview');await waitText('Receipt sent.');
    assert.equal((await count()).patches,1);
    console.log('PASS field inspection with explicit receipt');
    await queue([fill()]);await click('Check for commands');await waitText('Approve and insert text (no submit)');
    await page.evaluate(()=>[...bridgeRoot.querySelectorAll('button')].find(b=>b.textContent.startsWith('Approve and insert')).click());
    assert.equal((await count()).patches,1);
    await click('Approve and insert text (no submit)');await waitText('Text inserted locally.');
    assert.deepEqual(await count(),{patches:2,submits:0,events:0,value:'https://example.org/about/'});
    console.log('PASS trusted touch inserts one draft; synthetic click ignored; no events or submit');
    await queue([fill()]);await click('Check for commands');await waitText('Cannot preview:');
    assert.equal((await count()).patches,2);
    console.log('PASS nonempty field refused');
    await page.evaluate(()=>{document.getElementById('website').value='';mock.replaceOnPatch=true;});
    await queue([fill()]);await click('Check for commands');await waitText('review exact preview');await click('Approve and insert text (no submit)');await waitText('Field replaced.');
    assert.deepEqual(await count(),{patches:3,submits:0,events:0,value:''});
    console.log('PASS DOM replacement during network request prevented write');
    await page.evaluate(()=>{mock.replaceOnPatch=false;});
    await page.evaluate(()=>{document.title='Just a moment...';});
    await queue([make('inspect_fields')]);await click('Check for commands');await waitText('Security challenge detected');await click('Approve exact preview');await waitText('Receipt sent.');assert.equal((await count()).patches,4);
    const status=await page.evaluate(()=>mock.rows[0].result);assert.deepEqual(status,{status:'challenge'});
    console.log('PASS challenge returns status only');
    await page.evaluate(()=>{document.title='Public project listing';document.querySelector('form').remove();setTimeout(()=>{document.querySelector('main').insertAdjacentHTML('beforeend','<form><label for="website">Project website</label><input id="website" name="website" type="url"></form>');},500);});
    await queue([make('inspect_fields')]);await click('Check for commands');await waitText('Project website');await click('Cancel preview');console.log('PASS delayed form appears during bounded wait');
    await queue([make('read_title')]);await click('Check for commands');await waitText('Public project listing');await click('Stop / close');
    assert.equal(await page.locator('#iphone-browser-use-v050').count(),0);
    assert.equal((await count()).patches,4);
    console.log('PASS stop cancels pending local preview');
    const dynamic=await browser.newPage({viewport:{width:430,height:932},isMobile:true,hasTouch:true});
    const newTarget='https://example.net/submit';
    await dynamic.route('**/*',route=>route.request().url()===newTarget?route.fulfill({contentType:'text/html',body:'<!doctype html><title>New public page</title><main><p>Public listing</p></main>'}):route.abort());
    await dynamic.goto(newTarget);
    await dynamic.evaluate(()=>{
      window.gets=0;
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(opts){const r=attach.call(this,opts);window.bridgeRoot=r;return r;};
      window.GM={xmlHttpRequest:async req=>{window.gets++;return {status:200,responseText:'[]'};}};
    });
    await dynamic.addScriptTag({content:source.replace('const DYNAMIC = false','const DYNAMIC = true')});
    const button=async text=>dynamic.evaluate(t=>{const b=[...bridgeRoot.querySelectorAll('button')].find(b=>b.textContent===t);const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};},text);
    assert.equal(await dynamic.evaluate(()=>window.gets),0);
    assert.equal(await dynamic.evaluate(()=>[...bridgeRoot.querySelectorAll('button')].find(b=>b.textContent==='Check for commands').disabled),true);
    await dynamic.evaluate(()=>[...bridgeRoot.querySelectorAll('button')].find(b=>b.textContent==='Approve this public page').click());
    assert.equal(await dynamic.evaluate(()=>[...bridgeRoot.querySelectorAll('button')].find(b=>b.textContent==='Check for commands').disabled),true);
    let pos=await button('Approve this public page');await dynamic.touchscreen.tap(pos.x,pos.y);
    pos=await button('Check for commands');await dynamic.touchscreen.tap(pos.x,pos.y);
    await dynamic.waitForFunction(()=>window.gets===2);
    console.log('PASS dynamic page is inert before trusted local approval');
    pos=await button('Start live command reception');await dynamic.touchscreen.tap(pos.x,pos.y);
    await dynamic.waitForFunction(()=>window.gets>=4,{},{timeout:10000});
    pos=await button('Stop live reception');await dynamic.touchscreen.tap(pos.x,pos.y);
    const stoppedGets=await dynamic.evaluate(()=>window.gets);await dynamic.waitForTimeout(3300);assert.equal(await dynamic.evaluate(()=>window.gets),stoppedGets);
    console.log('PASS live reception checks automatically and stops on command');
    await dynamic.close();
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
