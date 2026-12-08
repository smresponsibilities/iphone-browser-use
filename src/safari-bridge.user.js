// ==UserScript==
// @name iPhoneBrowserUse — approval-only public page reader
// @namespace safari-bridge.local
// @version 0.3.0
// @description Explicitly approve public page metadata and navigation commands. No form submission.
// @match https://example.org/*
// @grant GM.xmlHttpRequest
// @connect PROJECT_REF.supabase.co
// @inject-into content
// @run-at document-end
// @noframes
// ==/UserScript==
(() => {
  'use strict';
  const API = 'https://PROJECT_REF.supabase.co/rest/v1/safari_commands';
  const KEY = 'PUBLISHABLE_KEY';
  const PAIR = 'PRIVATE_PAIRING_TOKEN';
  const ALLOWED = new Set(['https://example.org/','https://example.org/about/']);
  const ACTIONS = new Set(['read_title','read_headings','read_links','inspect_forms','navigate']);
  const clean = s => String(s || '').replace(/\s+/g,' ').trim().slice(0,200);
  function publicPage(raw) {
    try { const u = new URL(raw); return u.protocol === 'https:' && !u.username && !u.password && !u.port && ALLOWED.has(u.origin + u.pathname) ? u.origin + u.pathname : null; } catch { return null; }
  }
  function linkOrigin(raw, base) {
    try { const u = new URL(raw,base); if (u.protocol !== 'https:' || u.username || u.password || u.port) return null; return u.pathname === '/' ? u.origin + '/' : (publicPage(u.href) || u.origin + '/'); } catch { return null; }
  }
  function validate(cmd, current, now = Date.now()) {
    return !!cmd && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(cmd.id) && ACTIONS.has(cmd.action) && ALLOWED.has(cmd.target) && ALLOWED.has(current) && (cmd.action === 'navigate' || cmd.target === current) && cmd.result === null && Date.parse(cmd.expires_at)>now && Date.parse(cmd.expires_at)<=now+3600000;
  }
  function selectCommands(rows, current, now = Date.now()) {
    return Array.isArray(rows) ? rows.filter(c => validate(c,current,now)).slice(0,20) : [];
  }
  function previewUnchanged(cmd, doc, current, original, now = Date.now()) {
    return validate(cmd,current,now) && JSON.stringify(snapshot(cmd,doc,current)) === original;
  }
  function snapshot(cmd, doc, current) {
    switch(cmd.action) {
      case 'read_title': return {title:clean(doc.title)};
      case 'read_headings': return {headings:[...doc.querySelectorAll('main h1,main h2,main h3,body > h1,body > h2')].filter(e=>!e.closest('form,[contenteditable],[hidden]')).slice(0,20).map(e=>clean(e.textContent))};
      case 'read_links': return {links:[...new Set([...doc.querySelectorAll('main a[href],body > a[href]')].slice(0,150).map(a=>linkOrigin(a.getAttribute('href'),current)).filter(Boolean))].slice(0,40)};
      case 'inspect_forms': return {forms:[...doc.forms].slice(0,10).map(f=>({fields:[...f.elements].slice(0,40).map(e=>String(e.type||'').toLowerCase()).filter(t=>['text','email','url','search','tel','number','textarea','select-one','select-multiple','checkbox','radio','submit','button'].includes(t))}))};
      case 'navigate': return {navigation:'approved_not_verified',target:cmd.target};
      default: throw new Error('Unsupported command');
    }
  }
  // Export pure helpers only in Node's test environment; no runtime page API.
  if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') { module.exports={publicPage,linkOrigin,validate,snapshot,selectCommands,previewUnchanged}; return; }
  if (window.top !== window.self || !publicPage(location.href) || document.getElementById('iphone-browser-use-v030')) return;
  if (!/^[a-f0-9]{64}$/.test(PAIR) || !KEY.startsWith('sb_publishable_')) return;
  const host=document.createElement('div'); host.id='iphone-browser-use-v030';
  host.style.cssText='position:fixed!important;top:85px!important;left:12px!important;right:12px!important;z-index:2147483647!important;pointer-events:auto!important';
  const root=host.attachShadow({mode:'closed'}), panel=document.createElement('div');
  panel.style.cssText='max-width:480px;margin:auto;padding:14px;border-radius:12px;background:#152b22;color:white;font:15px/1.4 system-ui;box-shadow:0 4px 18px #0005';
  const msg=document.createElement('div'), preview=document.createElement('pre'), list=document.createElement('select');
  list.style.cssText='display:block;width:100%;margin-top:8px;padding:10px;font:14px system-ui;color:#123324;background:white;border-radius:8px';list.hidden=true;
  const label=document.createElement('div');label.textContent='iPhoneBrowserUse v0.3';label.style.cssText='font-weight:700;margin-bottom:6px';
  preview.style.cssText='max-height:180px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font:12px monospace';
  const makeButton=t=>{const b=document.createElement('button');b.textContent=t;b.style.cssText='display:block;width:100%;margin-top:8px;padding:12px;border:0;border-radius:8px;background:#e0f7e7;color:#123324;font:600 15px system-ui;touch-action:manipulation;pointer-events:auto';return b;};
  const check=makeButton('Check for commands'), approve=makeButton('Approve exact preview'), cancel=makeButton('Cancel preview'), minimize=makeButton('Minimize'), stop=makeButton('Stop / close'); approve.disabled=true;cancel.hidden=true;
  msg.textContent='Public pages only. Page data is not sent until approval.'; panel.append(label,msg,list,preview,check,approve,cancel,minimize,stop);const style=document.createElement('style');style.textContent='[hidden]{display:none!important}button:disabled{opacity:.55;cursor:not-allowed}';root.append(style,panel);(document.body||document.documentElement).append(host);
  let halted=false, busy=false, pending=null, shown=null, page=null, candidates=[], minimized=false;
  function clearPreview(){pending=null;shown=null;page=null;preview.textContent='';approve.disabled=true;cancel.hidden=true;}
  function showCandidate(index){clearPreview();const current=publicPage(location.href),cmd=candidates[index];if(!validate(cmd,current)){msg.textContent='Command expired or page changed. Check again.';return;}const data=snapshot(cmd,document,current);pending=cmd;shown=JSON.stringify(data);page=current;preview.textContent=JSON.stringify(data,null,2);msg.textContent=cmd.action+' — '+cmd.target+' — review exact preview before approval.';approve.disabled=false;cancel.hidden=false;}
  const request=async(method,query,data)=>{
    const headers={apikey:KEY,'x-bridge-pairing':PAIR,Accept:'application/json'};
    if(method==='PATCH'){headers['Content-Type']='application/json';headers.Prefer='return=representation';}
    const r=await GM.xmlHttpRequest({method,url:API+query,headers,timeout:15000,responseType:'text',anonymous:true,...(data===undefined?{}:{data:JSON.stringify(data)})});
    if(!r||r.status<200||r.status>=300)throw new Error('Relay HTTP '+(r?.status??'unknown'));return JSON.parse(r.responseText);
  };
  list.addEventListener('change',e=>{if(e.isTrusted&&!busy&&!halted)showCandidate(Number(list.value));});
  cancel.addEventListener('click',e=>{if(!e.isTrusted||halted||busy)return;clearPreview();list.hidden=true;candidates=[];msg.textContent='Preview cancelled. Nothing sent.';});
  minimize.addEventListener('click',e=>{if(!e.isTrusted||halted||busy)return;minimized=!minimized;clearPreview();candidates=[];list.hidden=true;for(const el of [msg,preview,check,approve,stop])el.hidden=minimized;minimize.textContent=minimized?'Open iPhoneBrowserUse':'Minimize';if(!minimized)msg.textContent='Check for a command to begin.';});
  stop.addEventListener('click',e=>{if(!e.isTrusted)return;halted=true;pending=null;shown=null;host.remove();});
  check.addEventListener('click',async e=>{
    if(!e.isTrusted||halted||busy)return;busy=true;check.disabled=true;list.disabled=true;list.hidden=true;clearPreview();candidates=[];
    try {
      if(typeof GM==='undefined'||typeof GM.xmlHttpRequest!=='function')throw new Error('Userscripts network permission unavailable');
      const current=publicPage(location.href);if(!current)throw new Error('Page not approved');
      const rows=await request('GET','?select=id,action,target,expires_at,result&result=is.null&order=created_at.asc&limit=20');if(halted)return;
      candidates=selectCommands(rows,current);if(!candidates.length){msg.textContent='No valid command for this page. Ask ChatGPT to queue one.';return;}
      list.replaceChildren();candidates.forEach((cmd,i)=>{const option=document.createElement('option');option.value=String(i);option.textContent=cmd.action+' · '+cmd.target;list.append(option);});list.value='0';list.hidden=candidates.length<2;showCandidate(0);
    }catch(err){if(!halted)msg.textContent='Check failed: '+clean(err.message);}finally{busy=false;if(!halted){check.disabled=false;list.disabled=false;}}
  });
  approve.addEventListener('click',async e=>{
    if(!e.isTrusted||halted||busy||!pending||approve.disabled)return;busy=true;approve.disabled=true;check.disabled=true;
    const cmd=pending, data=shown;pending=null;shown=null;cancel.hidden=true;list.hidden=true;list.disabled=true;candidates=[];
    try {
      if(publicPage(location.href)!==page||!previewUnchanged(cmd,document,page,data))throw new Error('Page or preview changed; check again');
      if(halted)return;
      const rows=await request('PATCH','?id=eq.'+encodeURIComponent(cmd.id)+'&result=is.null&select=id,result',{result:JSON.parse(data)});
      if(halted)return;if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==cmd.id)throw new Error('No new receipt; check with ChatGPT');
      msg.textContent='Receipt sent. Ask ChatGPT to verify.';preview.textContent='';
      if(cmd.action==='navigate'&&publicPage(location.href)===page&&ALLOWED.has(cmd.target))location.assign(cmd.target);
    }catch(err){if(!halted)msg.textContent='Approval failed: '+clean(err.message);}finally{busy=false;if(!halted){check.disabled=false;list.disabled=false;}}
  });
})();
