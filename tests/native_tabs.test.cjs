'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createTabBroker}=require('../native/broker.js');
const target='https://shivammahajan.com/diypets/';
function fixture(){
  let time=0,n=0,id=10,hook;
  const rows=new Map(),calls=[];
  const tabs={
    async create(o){calls.push(['create',o]);const t={id:++id,url:o.url,incognito:false,active:o.active,status:'complete'};rows.set(t.id,t);return {...t};},
    async get(i){calls.push(['get',i]);const t=rows.get(i);if(!t)throw Error('missing');const copy={...t};if(hook){const f=hook;hook=null;await f();}return copy;},
    async update(i,o){calls.push(['update',i,o]);rows.get(i).active=o.active;return {...rows.get(i)};},
    async remove(i){calls.push(['remove',i]);rows.delete(i);}
  };
  const broker=createTabBroker(tabs,{targets:[target],now:()=>time,token:()=>String(++n)});
  return {broker,tabs,rows,calls,advance:ms=>{time+=ms;},onGet:f=>{hook=f;}};
}
test('opens only approved exact URLs and inventories only managed tabs',async()=>{
 const f=fixture();f.rows.set(1,{id:1,url:'https://private.example/',incognito:false,status:'complete'});
 await assert.rejects(f.broker.open(target+'?q=secret',false));await assert.rejects(f.broker.open('https://chatgpt.com/',false));
 const a=await f.broker.open(target,false);assert.equal(a.state,'ready');assert.equal(a.active,false);assert.equal(Object.hasOwn(a,'id'),false);
 assert.deepEqual(await f.broker.list(),[a]);assert.ok(!f.calls.some(c=>c[1]===1));
});
test('focus and close only an exact current active managed tab',async()=>{
 const f=fixture(),a=await f.broker.open(target,false);
 await assert.rejects(f.broker.close(a.handle));await assert.rejects(f.broker.focus('11'));
 assert.deepEqual(await f.broker.focus(a.handle),{status:'focus_requested'});
 assert.deepEqual(await f.broker.close(a.handle),{status:'close_requested'});
 assert.deepEqual(await f.broker.list(),[]);assert.equal(f.rows.size,0);
});
test('navigation and reload revoke ownership before tab action',async()=>{
 const f=fixture(),a=await f.broker.open(target,true);
 f.broker.changed(11,{status:'loading'});await assert.rejects(f.broker.close(a.handle));
 const b=await f.broker.open(target,false);f.rows.get(12).url='https://private.example/';
 assert.deepEqual(await f.broker.list(),[]);await assert.rejects(f.broker.focus(b.handle));assert.ok(!f.calls.some(c=>c[0]==='remove'||c[0]==='update'));
});
test('event during asynchronous lookup invalidates action',async()=>{
 const f=fixture(),a=await f.broker.open(target,true);
 f.onGet(()=>f.broker.changed(11,{url:'https://private.example/'}));
 await assert.rejects(f.broker.close(a.handle));assert.ok(!f.calls.some(c=>c[0]==='remove'));
});
test('missing permission, incognito, removal and pending foreign URL fail closed',async()=>{
 const f=fixture(),a=await f.broker.open(target,true);
 delete f.rows.get(11).url;await assert.rejects(f.broker.close(a.handle));
 const b=await f.broker.open(target,true);f.rows.get(12).incognito=true;await assert.rejects(f.broker.close(b.handle));
 const c=await f.broker.open(target,true);f.rows.get(13).pendingUrl='https://private.example/';await assert.rejects(f.broker.close(c.handle));
 const d=await f.broker.open(target,true);f.broker.drop(14);await assert.rejects(f.broker.close(d.handle));
 assert.deepEqual(await f.broker.list(),[]);assert.ok(!f.calls.some(c=>c[0]==='remove'));
});
test('expiry, forgetting and background restart do not close or restore tabs',async()=>{
 const f=fixture(),a=await f.broker.open(target,true);
 f.advance(600000);await assert.rejects(f.broker.close(a.handle));
 const b=await f.broker.open(target,true);assert.equal(f.broker.forget(b.handle),true);
 assert.deepEqual(await f.broker.list(),[]);
 const restarted=createTabBroker(f.tabs,{targets:[target]});
 assert.deepEqual(await restarted.list(),[]);assert.equal(f.rows.size,2);
});
test('bounded open count and strict foreground option',async()=>{
 const f=fixture();await assert.rejects(f.broker.open(target,1));
 for(let i=0;i<8;i++)await f.broker.open(target,false);
 await assert.rejects(f.broker.open(target,false));assert.equal(f.rows.size,8);
});
test('runtime messages only from extension popup, not content or other extensions',async()=>{
 let listener;
 const runtime={id:'test-extension',getURL:path=>'safari-web-extension://test/'+path,onMessage:{addListener:f=>{listener=f;}}};
 const event={addListener(){}},tabs={onUpdated:event,onRemoved:event,onReplaced:event};
 vm.runInNewContext(fs.readFileSync('native/background.js','utf8'),{browser:{tabs,runtime},createTabBroker:()=>({list:async()=>[]})});
 const msg={action:'list'},popup={id:runtime.id,url:runtime.getURL('popup.html')};
 assert.equal(listener(msg,{...popup,tab:{id:1}}),false);assert.equal(listener(msg,{...popup,url:target}),false);
 assert.equal(listener(msg,{...popup,id:'another'}),false);
 assert.equal((await listener(msg,popup)).ok,true);
});
test('manifest does not request broad tab, page injection, relay or private permissions',()=>{
 const m=JSON.parse(fs.readFileSync('native/manifest.json','utf8'));
 assert.deepEqual(m.host_permissions,['https://shivammahajan.com/*']);assert.equal(m.background.persistent,false);
 for(const key of ['content_scripts','externally_connectable','permissions','optional_permissions'])assert.equal(Object.hasOwn(m,key),false);
});

test('concurrent popup mutations are refused, never queued for later',async()=>{
 const f=fixture(),a=await f.broker.open(target,true);
 let release,entered;
 const gate=new Promise(r=>{release=r;}),started=new Promise(r=>{entered=r;});
 f.onGet(async()=>{entered();await gate;});
 const first=f.broker.focus(a.handle);await started;
 await assert.rejects(f.broker.close(a.handle),/in progress/);
 release();await first;
 assert.equal(f.calls.filter(c=>c[0]==='remove').length,0);
 assert.deepEqual(await f.broker.close(a.handle),{status:'close_requested'});
});
