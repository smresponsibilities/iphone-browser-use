'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright-core');
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const target='https://shivammahajan.com/diypets/';
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(target=>{
   window.calls=[];window.entries=[];window.allowClose=false;
   window.confirm=()=>window.allowClose;
   window.browser={runtime:{sendMessage:async msg=>{
     calls.push(msg);
     if(msg.action==='list')return {ok:true,targets:[target],tabs:entries};
     if(msg.action==='open'){entries=[{handle:'managed-1',url:msg.url,state:'ready',active:msg.foreground}];return {ok:true};}
     if(msg.handle!=='managed-1')return {ok:false,error:'Invalid handle'};
     if(msg.action==='focus'){entries[0].active=true;return {ok:true};}
     if(msg.action==='close'||msg.action==='forget'){entries=[];return {ok:true};}
     return {ok:false,error:'Unsupported'};
   }}};
 },target);
 const root=path.resolve('native'),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
 await page.route('**/*',route=>{
   const u=new URL(route.request().url()),name=u.pathname.slice(1);
   if(u.origin!=='https://popup.test'||!['popup.html','popup.js','popup.css'].includes(name))return route.abort();
   return route.fulfill({contentType:mime[path.extname(name)],body:fs.readFileSync(path.join(root,name))});
 });
 await page.goto('https://popup.test/popup.html');
 await page.waitForFunction(()=>document.querySelector('#target').options.length===1);
 await page.evaluate(()=>document.querySelector('#open').click());
 assert.equal(await page.evaluate(()=>calls.filter(x=>x.action==='open').length),0);
 await page.getByRole('button',{name:'Open approved tab'}).tap();
 await page.getByRole('button',{name:'Focus',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Close',exact:true}).count(),0);
 assert.deepEqual(await page.evaluate(()=>calls.find(x=>x.action==='open')),{action:'open',url:target,foreground:false});
 await page.getByRole('button',{name:'Focus',exact:true}).tap();
 await page.getByRole('button',{name:'Close',exact:true}).waitFor();
 await page.screenshot({path:'build/native-popup.png'});
 await page.getByRole('button',{name:'Close',exact:true}).tap();
 assert.equal(await page.evaluate(()=>calls.filter(x=>x.action==='close').length),0);
 await page.evaluate(()=>{allowClose=true;});
 await page.getByRole('button',{name:'Close',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#tabs').children.length===0);
 await page.getByRole('checkbox').check();
 await page.getByRole('button',{name:'Open approved tab'}).tap();
 await page.getByRole('button',{name:'Forget',exact:true}).waitFor();
 await page.getByRole('button',{name:'Forget',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#tabs').children.length===0);
 assert.deepEqual(await page.evaluate(()=>calls.filter(x=>x.action==='open').map(x=>x.foreground)),[false,true]);
 assert.equal(await page.evaluate(()=>calls.filter(x=>x.action==='close').length),1);
 assert.deepEqual(errors,[]);
 console.log('PASS mobile popup, trusted actions, foreground/background choice, confirmed close and forget');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
