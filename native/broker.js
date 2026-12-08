'use strict';
// Memory-only ownership. A background unload loses ownership rather than silently restoring it.
function createTabBroker(tabs,{now=Date.now,token=()=>crypto.randomUUID(),targets}){
  const approved=new Set(targets),entries=new Map();
  const maxAge=10*60*1000,maxEntries=8;
  const drop=id=>{for(const [key,e] of entries)if(e.id===id)entries.delete(key);};
  const alive=e=>entries.get(e.handle)===e&&now()<e.expires;
  function prune(){for(const [k,e] of entries)if(!alive(e))entries.delete(k);}
  function changed(id,change){
    for(const [key,e] of entries)if(e.id===id&&(
      (Object.hasOwn(change,'url')&&change.url!==e.url)||
      (e.ready&&change.status==='loading')
    ))entries.delete(key);
  }
  async function inspect(e){
    if(!alive(e))return null;
    let t;
    try{t=await tabs.get(e.id);}catch{entries.delete(e.handle);return null;}
    if(!alive(e))return null;
    if(!t||t.id!==e.id||t.incognito!==false||t.url!==e.url||t.pendingUrl&&t.pendingUrl!==e.url){
      // Unknown URLs are never shown or acted on; ownership is revoked.
      entries.delete(e.handle);return null;
    }
    if(t.status!=='complete')return {state:'loading',active:false};
    e.ready=true;return {state:'ready',active:t.active===true};
  }
  async function list(){
    prune();const out=[];
    for(const e of [...entries.values()]){
      const state=await inspect(e);
      if(state&&alive(e))out.push({handle:e.handle,url:e.url,expires:e.expires,...state});
    }
    return out;
  }
  let opening=false;
  async function open(url,foreground){
    prune();
    if(opening||entries.size>=maxEntries||!approved.has(url)||typeof foreground!=='boolean')throw Error('Open request refused');
    opening=true;
    try{
      const t=await tabs.create({url,active:foreground});
      if(!Number.isInteger(t?.id)||t.incognito!==false||t.url!==url)throw Error('Tab opened but ownership could not be verified; inspect Safari manually');
      const e={handle:token(),id:t.id,url,expires:now()+maxAge,ready:false};
      if(entries.has(e.handle)||[...entries.values()].some(x=>x.id===e.id))throw Error('Tab identity conflict');
      entries.set(e.handle,e);
      const state=await inspect(e);
      if(!state)throw Error('Tab changed before enrollment; inspect Safari manually');
      return {handle:e.handle,url,expires:e.expires,...state};
    }finally{opening=false;}
  }
  // Serialize mutations across popup instances; never queue a second stale action.
  let mutating=false;
  async function mutate(handle,closing){
    if(mutating)throw Error('Another tab action is in progress');
    mutating=true;
    try{
      const e=entries.get(handle),s=e&&await inspect(e);
      if(!s||s.state!=='ready'||!alive(e))throw Error('Tab no longer managed');
      if(closing){
        if(!s.active)throw Error('Focus the managed tab before closing it');
        entries.delete(handle);await tabs.remove(e.id);
        return {status:'close_requested'};
      }
      await tabs.update(e.id,{active:true});
      return {status:'focus_requested'};
    }finally{mutating=false;}
  }
  const focus=handle=>mutate(handle,false),close=handle=>mutate(handle,true);
  return {list,open,focus,close,forget:handle=>entries.delete(handle),changed,drop};
}
if(typeof module!=='undefined')module.exports={createTabBroker};
