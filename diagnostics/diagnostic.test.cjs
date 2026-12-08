const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync('diagnostics/iphone-browser-use-diagnostic.user.js','utf8');
function harness({gm=true,body=true,top=true}={}){
  let root=[], listeners={};
  const element=()=>({style:{},children:[],appendChild(e){this.children.push(e)},addEventListener(n,f){this[n]=f},remove(){root=root.filter(e=>e!==this)}});
  const mount={appendChild(e){root.push(e)}};
  const document={body:body?mount:null,createElement:element,getElementById(id){return root.find(e=>e.id===id)},addEventListener(n,f){listeners[n]=f}};
  const window={self:{}};window.top=top?window.self:{};
  const noNetwork=()=>{throw Error('Network request attempted')};
  const ctx={document,window,fetch:noNetwork,XMLHttpRequest:noNetwork,WebSocket:noNetwork};
  if(gm)ctx.GM={xmlHttpRequest:noNetwork};
  const run=()=>vm.runInNewContext(source,ctx);
  return {run,panels:()=>root,ready(){document.body=mount;listeners.DOMContentLoaded()}};
}
test('detects injection and GM API without network calls',()=>{const h=harness();h.run();assert.match(h.panels()[0].textContent,/Script injected: YES\nGM network API: AVAILABLE\nTop frame: YES\nNo data sent\./)});
test('missing GM API is reported',()=>{const h=harness({gm:false});h.run();assert.match(h.panels()[0].textContent,/GM network API: MISSING/)});
test('deferred DOM initialization',()=>{const h=harness({body:false});h.run();assert.equal(h.panels().length,0);h.ready();assert.equal(h.panels().length,1)});
test('duplicate injection and dismiss',()=>{const h=harness();h.run();h.run();assert.equal(h.panels().length,1);h.panels()[0].children[0].click();assert.equal(h.panels().length,0)});
test('iframe status and restricted metadata',()=>{const h=harness({top:false});h.run();assert.match(h.panels()[0].textContent,/Top frame: NO/);assert.match(source,/^\/\/ @noframes$/m);assert.deepEqual([...source.matchAll(/^\/\/ @match (.+)$/gm)].map(x=>x[1]),['https://example.org/*','https://shivammahajan.com/*']);assert.doesNotMatch(source,/sb_publishable_|x-bridge-pairing|supabase\.co/)});
