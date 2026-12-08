'use strict';
const $=id=>document.getElementById(id),status=$('status'),select=$('target'),list=$('tabs');
let busy=false;
async function call(msg){
  const r=await browser.runtime.sendMessage(msg);
  if(!r?.ok)throw Error(r?.error||'Extension unavailable');
  return r;
}
function button(label,handler){
  const b=document.createElement('button');b.textContent=label;b.addEventListener('click',e=>{if(e.isTrusted)void run(handler);});return b;
}
async function refresh(){
  const r=await call({action:'list'});
  const prior=select.value;select.replaceChildren();
  for(const url of r.targets){const o=document.createElement('option');o.value=url;o.textContent=url;select.append(o);}
  if(r.targets.includes(prior))select.value=prior;
  list.replaceChildren();
  for(const t of r.tabs){
    const li=document.createElement('li'),label=document.createElement('div');label.textContent=t.url+' — '+t.state+(t.active?' · active':'');li.append(label);
    if(t.state==='ready'){
      li.append(button('Focus',async()=>{await call({action:'focus',handle:t.handle});status.textContent='Focus requested.';}));
      if(t.active)li.append(button('Close',async()=>{if(!confirm('Close this active approved tab? Unsaved changes may be lost.'))return;await call({action:'close',handle:t.handle});status.textContent='Close requested.';}));
    }
    li.append(button('Forget',async()=>{await call({action:'forget',handle:t.handle});status.textContent='Tab forgotten, not closed.';}));list.append(li);
  }
}
async function run(task){
  if(busy)return;busy=true;
  try{await task();await refresh();}catch(err){status.textContent=err.message;}
  finally{busy=false;}
}
$('open').addEventListener('click',e=>{if(e.isTrusted)void run(async()=>{await call({action:'open',url:select.value,foreground:$('foreground').checked});status.textContent='Approved tab requested.';});});
$('refresh').addEventListener('click',e=>{if(e.isTrusted)void run(async()=>{});});
void run(async()=>{});
