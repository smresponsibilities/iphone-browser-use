// ==UserScript==
// @name iPhoneBrowserUse — approval-only public page assistant
// @namespace safari-bridge.local
// @version 0.8.0
// @description Connect an approved public page to a bounded interactive session. No automatic submissions.
// @match https://example.org/*
// @grant GM.xmlHttpRequest
// @grant GM.openInTab
// @grant GM.closeTab
// @grant GM.setClipboard
// @connect PROJECT_REF.supabase.co
// @inject-into content
// @run-at document-end
// @noframes
// ==/UserScript==
(() => {
  'use strict';
  const API = 'https://PROJECT_REF.supabase.co/rest/v1/safari_commands_v06';
  const KEY = 'PUBLISHABLE_KEY';
  const PAIR = 'PRIVATE_PAIRING_TOKEN';
  const ALLOWED = new Set(['https://example.org/','https://example.org/about/']);
  const DYNAMIC = false; // Installer may explicitly opt into per-page activation.
  const ACTIONS = new Set(['read_title','read_headings','read_links','inspect_forms','read_page','inspect_fields','fill_field','fill_batch','verify_fields','navigate']);
  const clean = s => String(s || '').replace(/\s+/g,' ').trim().slice(0,200);
  const privateHost = h => /(?:^|\.)(?:chatgpt\.com|chat\.openai\.com)$/i.test(h);
  function eligibleURL(raw) {
    try {
      const u=new URL(raw);
      if(privateHost(u.hostname)||u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||!u.hostname.includes('.')||/^[\d.]+$/.test(u.hostname)||u.hostname.includes(':')||/(?:^|\.)(?:local|localhost|internal|onion|test|invalid)$/.test(u.hostname))return null;
      if(!/^\/[-A-Za-z0-9/_]*$/.test(u.pathname))return null;
      if(/(?:^|[.-])(?:mail|webmail|bank|payment|payments|auth|accounts|login|wallet|admin|dashboard)(?:[.-]|$)/i.test(u.hostname)||/(?:^|\/)(?:login|signin|sign-in|signup|register|account|accounts|auth|oauth|admin|dashboard|checkout|payment|payments|wallet|settings|profile|inbox|messages|password|reset|billing)(?:\/|$)/i.test(decodeURIComponent(u.pathname)))return null;
      return u.origin+u.pathname;
    }catch{return null;}
  }
  function publicPage(raw) {
    try { const u = new URL(raw); return u.protocol === 'https:' && !u.username && !u.password && !u.port && ALLOWED.has(u.origin + u.pathname) ? u.origin + u.pathname : null; } catch { return null; }
  }
  function linkOrigin(raw, base) {
    try { const u = new URL(raw,base); if (u.protocol !== 'https:' || u.username || u.password || u.port) return null; return u.pathname === '/' ? u.origin + '/' : (publicPage(u.href) || u.origin + '/'); } catch { return null; }
  }
  const projectLabel = /^(?:(?:project|product|tool|app|repository) (?:name|title|url|website|description|summary|tagline)|name of (?:the )?(?:project|product|tool|app)|(?:website|homepage|repository|github|source code)(?: url)?|title|description|short description|summary|tagline|url|link|github repository(?: url)?|repository link|project link)$/i;
  const plainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const exactKeys = (v, keys) => plainObject(v) && Object.keys(v).length === keys.length && keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
  function safeText(value,type) {
    if(typeof value!=='string'||!value.trim()||value.length>1000||/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value))return false;
    if(type==='textarea')return true;
    if(/[\r\n]/.test(value))return false;
    if(type==='url'){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash;}catch{return false;}}
    return type==='text';
  }
  function pageState(doc) {
    const title=clean(doc?.title);
    if(/^(just a moment|attention required|access denied|verify (?:you are|you're) human|security check|checking your browser)/i.test(title)||doc?.querySelector?.('#challenge-form,#cf-challenge-running,#cf-challenge-stage,form[action*="/cdn-cgi/challenge-platform/"]'))return 'challenge';
    if(doc?.querySelector?.('input[type="password"],input[autocomplete*="password"],input[autocomplete="one-time-code"]'))return 'sensitive_form';
    return 'ready';
  }
  function projectFieldPayload(p,withText=true) {
    const keys=['form','field','label','type',...(withText?['text']:[])];
    const bound=withText&&exactKeys(p,[...keys,'observation_id','ref'])&&typeof p.observation_id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(p.observation_id)&&typeof p.ref==='string'&&/^f(?:[1-9]|[1-3][0-9]|40)$/.test(p.ref);
    return (exactKeys(p,keys)||bound)&&Number.isInteger(p.form)&&p.form>=0&&p.form<11&&Number.isInteger(p.field)&&p.field>=0&&p.field<40&&typeof p.label==='string'&&p.label.length<=100&&projectLabel.test(p.label)&&['text','url','textarea'].includes(p.type)&&(!withText||safeText(p.text,p.type));
  }
  function groupPayload(p,withText=true) {
    return exactKeys(p,['fields'])&&Array.isArray(p.fields)&&p.fields.length>=1&&p.fields.length<=4&&p.fields.every(f=>projectFieldPayload(f,withText))&&new Set(p.fields.map(f=>f.form+':'+f.field)).size===p.fields.length;
  }
  function validPayload(cmd,current) {
    const p=cmd.payload;
    if(cmd.action==='navigate')return exactKeys(p,['from'])&&p.from===current&&ALLOWED.has(p.from);
    if(cmd.action==='fill_field')return projectFieldPayload(p);
    if(cmd.action==='fill_batch')return groupPayload(p);
    if(cmd.action==='verify_fields')return groupPayload(p,false);
    if(cmd.action==='read_page'&&exactKeys(p,['format'])&&p.format==='semantic_v1')return true;
    return exactKeys(p,[]);
  }
  function visible(el,doc) {
    if(!el||!el.isConnected||el.closest('[hidden],[inert],[aria-hidden="true"],[contenteditable="true"]')||!el.getClientRects().length)return false;
    for(let node=el;node;node=node.parentElement){const style=doc.defaultView.getComputedStyle(node);if(style.visibility!=='visible'||style.display==='none'||Number(style.opacity)===0)return false;}
    return true;
  }
  function fieldAt(doc,formIndex,fieldIndex) {
    const form=doc.forms[formIndex], el=formIndex===10?Array.from(doc.querySelectorAll('input,textarea')).filter(e=>!e.form).slice(0,40)[fieldIndex]:form?.elements[fieldIndex];
    if(!el||(formIndex!==10&&!form)||pageState(doc)!=='ready'||form?.querySelector('input[type="password"],input[autocomplete*="password"],input[autocomplete="one-time-code"]')||!visible(el,doc)||el.disabled||el.readOnly||el.matches(':disabled')||el.closest('[aria-disabled="true"]'))return null;
    const type=String(el.type||'').toLowerCase();
    if(!((el.tagName==='INPUT'&&['text','url'].includes(type))||(el.tagName==='TEXTAREA'&&type==='textarea')))return null;
    if(/password|passwd|secret|token|otp|credit|card|bank|payment|email|phone|username|address|auth|login|credential|pin/i.test([el.name,el.id,el.autocomplete].join(' ')))return null;
    const ref=(el.getAttribute('aria-labelledby')||'').split(/\s+/).filter(Boolean);
    const referenced=ref.map(id=>doc.getElementById?.(id)).filter(e=>e&&!e.matches?.('input,textarea,select,[contenteditable]')&&!e.querySelector?.('input,textarea,select,[contenteditable]')).map(e=>e.textContent).join(' ');
    const native=[...el.labels||[]].filter(l=>!l.querySelector?.('textarea,select,[contenteditable]')).map(l=>l.textContent).join(' ');
    const label=clean(referenced||el.getAttribute('aria-label')||native||el.getAttribute('placeholder')||'').replace(/\s*[:*]\s*$/,'');
    if(label.length>100||!projectLabel.test(label))return null;
    return {el,meta:{form:formIndex,field:fieldIndex,label,type}};
  }
  function inspectFields(doc) {
    const fields=[];
    for(let f=0;f<Math.min(doc.forms.length,10);f++)for(let i=0;i<Math.min(doc.forms[f].elements.length,40);i++){
      const entry=fieldAt(doc,f,i);if(entry)fields.push(entry.meta);
      if(fields.length>=40)return fields;
    }
    if(typeof doc.querySelectorAll==='function')for(let i=0;i<40&&fields.length<40;i++){const entry=fieldAt(doc,10,i);if(entry)fields.push(entry.meta);}
    return fields;
  }
  // One bounded, document-local observation. Never restore refs from storage.
  let observed=null;
  function fieldReference(p,doc,entry,target){
    if(!Object.hasOwn(p,'observation_id'))return true; // legacy positional commands retain their old approval path
    if(!observed||observed.doc!==doc||observed.id!==p.observation_id||observed.target!==target||Date.now()>=observed.until)return false;
    const item=observed.fields.get(p.ref);
    return !!item&&item.node===entry?.el&&item.meta.form===p.form&&item.meta.field===p.field&&item.meta.label===p.label&&item.meta.type===p.type;
  }
  function fillCandidate(cmd,doc) {
    const p=cmd.payload, entry=fieldAt(doc,p.form,p.field);
    if(!entry||entry.meta.label!==p.label||entry.meta.type!==p.type||!fieldReference(p,doc,entry,cmd.target)||entry.el.value!==''||!safeText(p.text,p.type)||(entry.el.maxLength>=0&&p.text.length>entry.el.maxLength))throw new Error('Field unavailable, changed, already filled or too short. Inspect again.');
    return entry;
  }
  function applyDraft(cmd,doc,expected) {
    const entry=fillCandidate(cmd,doc);
    if(entry.el!==expected)throw new Error('Field replaced. No text inserted.');
    const proto=entry.meta.type==='textarea'?doc.defaultView.HTMLTextAreaElement.prototype:doc.defaultView.HTMLInputElement.prototype;
    const setter=Object.getOwnPropertyDescriptor(proto,'value')?.set;
    if(!setter)throw new Error('Native field setter unavailable. Paste manually.');
    setter.call(entry.el,cmd.payload.text);
    if(entry.el.value!==cmd.payload.text)throw new Error('Site rejected the text. Review the field manually.');
    // Do not dispatch input/change/keyboard events or click/submit controls.
  }
  const isDraft=cmd=>['fill_field','fill_batch'].includes(cmd.action);
  function draftEntries(cmd,doc) {
    const payloads=cmd.action==='fill_batch'?cmd.payload.fields:[cmd.payload];
    return payloads.map(payload=>({cmd:{...cmd,payload},entry:fillCandidate({...cmd,payload},doc)}));
  }
  function checkDraftNodes(cmd,doc,expected) {
    const entries=draftEntries(cmd,doc);
    if(entries.length!==expected.length||entries.some((x,i)=>x.entry.el!==expected[i]))throw new Error('Field replaced. No text inserted.');
    return entries;
  }
  function applyBatch(cmd,doc,expected) {
    const entries=checkDraftNodes(cmd,doc,expected);
    let written=0;
    for(const [i,x] of entries.entries()){
      try{applyDraft(x.cmd,doc,expected[i]);const p=x.cmd.payload;draftHistory.set(p.form+':'+p.field,{node:expected[i],label:p.label,type:p.type,text:p.text});written++;}
      catch{throw new Error('Stopped after '+written+' field(s). Review the page; no submit was triggered.');}
    }
    return written;
  }
  function inspectReport(doc) {
    const state=pageState(doc);
    if(state!=='ready')return {status:state,fields:[]};
    const fields=inspectFields(doc);
    const nativeControls=doc.querySelectorAll?.('input,textarea,select').length??0;
    return {status:fields.length?'ready':doc.forms.length||nativeControls?'unsupported_fields':'no_eligible_fields',fields,forms:Math.min(doc.forms.length,100),nativeControls:Math.min(nativeControls,500)};
  }
  const draftHistory=new Map();
  function verifyFields(cmd,doc) {
    return {status:pageState(doc),fields:cmd.payload.fields.map(p=>{
      const entry=fieldAt(doc,p.form,p.field);
      if(!entry||entry.meta.label!==p.label||entry.meta.type!==p.type)return {...p,state:'unavailable'};
      const prior=draftHistory.get(p.form+':'+p.field);
      return {...p,state:prior&&prior.node===entry.el&&prior.label===p.label&&prior.type===p.type?(entry.el.value===prior.text?'matches_approved_draft':'changed_since_draft'):entry.el.value===''?'empty':'nonempty'};
    })};
  }
  function pageText(doc) {
    const chunks=[];
    for(const el of doc.querySelectorAll('main h1,main h2,main h3,main p,article h1,article h2,article p,body > h1,body > p')){
      if(chunks.length>=25)break;
      if(!visible(el,doc)||el.closest('form,nav,aside,[contenteditable],dialog,[role="dialog"]')||el.querySelector('input,textarea,select,[contenteditable],[hidden],[aria-hidden="true"]'))continue;
      const value=clean(el.innerText);if(value)chunks.push(value);
    }
    return {text:chunks};
  }
  function semanticObservation(cmd,doc,current){
    observed=null;
    const headings=[],links=[],fields=[],refs=new Map();
    // Reuse public-content restrictions; no DOM HTML, inputs, cookies, storage or full accessibility tree.
    const publicNode=el=>visible(el,doc)&&!el.closest('form,nav,aside,[contenteditable],dialog,[role="dialog"]')&&!el.querySelector('input,textarea,select,[contenteditable],[hidden],[aria-hidden="true"]');
    for(const el of Array.from(doc.querySelectorAll('main h1,main h2,main h3,article h1,article h2,body > h1,body > h2')).slice(0,150)){
      if(headings.length>=12)break;
      if(!publicNode(el))continue;
      const name=clean(el.innerText).slice(0,100);if(name)headings.push({level:Number(el.tagName.slice(1)),name});
    }
    const seen=new Set();
    for(const el of Array.from(doc.querySelectorAll('main a[href],article a[href],body > a[href]')).slice(0,150)){
      if(links.length>=12)break;
      if(!publicNode(el))continue;
      const name=clean(el.innerText).slice(0,80);if(!name)continue;
      let u;try{u=new URL(el.getAttribute('href'),current);}catch{continue;}
      if(u.protocol!=='https:'||u.username||u.password||u.port||privateHost(u.hostname))continue;
      const exact=eligibleURL(u.href)===u.href&&ALLOWED.has(u.href);
      const url=exact?u.href:u.origin+'/';
      if(!eligibleURL(url)||url.length>200)continue;
      const key=JSON.stringify([name,url]);if(seen.has(key))continue;seen.add(key);
      links.push({name,url,approved_destination:exact});
    }
    for(const meta of inspectFields(doc).slice(0,12)){
      const entry=fieldAt(doc,meta.form,meta.field);
      if(!entry||JSON.stringify(entry.meta)!==JSON.stringify(meta))continue;
      const ref='f'+(fields.length+1);
      refs.set(ref,{node:entry.el,meta});
      fields.push({ref,...meta});
    }
    const until=Math.min(Date.now()+120000,Date.parse(cmd.expires_at));
    const result={format:'semantic_v1',observation_id:cmd.id,expires_at:new Date(until).toISOString(),target:current,title:clean(doc.title).slice(0,100),headings,links,fields};
    if(until<=Date.now()||new TextEncoder().encode(JSON.stringify(result)).length>11000)return {status:'observation_unavailable'};
    observed={id:cmd.id,doc,target:current,until,fields:refs};
    return result;
  }
  function validate(cmd, current, now = Date.now()) {
    return !!cmd && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(cmd.id) && ACTIONS.has(cmd.action) && eligibleURL(cmd.target)===cmd.target && eligibleURL(current)===current && ALLOWED.has(cmd.target) && ALLOWED.has(current) && (cmd.action === 'navigate' || cmd.target === current) && validPayload(cmd,current) && cmd.result === null && Date.parse(cmd.expires_at)>now && Date.parse(cmd.expires_at)<=now+3600000;
  }
  function selectCommands(rows, current, now = Date.now()) {
    return Array.isArray(rows) ? rows.filter(c => validate(c,current,now)).slice(0,20) : [];
  }
  function previewUnchanged(cmd, doc, current, original, now = Date.now()) {
    return validate(cmd,current,now) && JSON.stringify(snapshot(cmd,doc,current)) === original;
  }
  function snapshot(cmd, doc, current) {
    const state=pageState(doc);
    if(state!=='ready'){observed=null;if(isDraft(cmd))throw new Error('Page requires manual attention. No draft inserted.');return {status:state};}
    switch(cmd.action) {
      case 'read_title': return {title:clean(doc.title)};
      case 'read_headings': return {headings:[...doc.querySelectorAll('main h1,main h2,main h3,body > h1,body > h2')].filter(e=>visible(e,doc)&&!e.closest('form,nav,aside,[contenteditable],[hidden],dialog,[role="dialog"]')&&!e.querySelector('input,textarea,select,[contenteditable],[hidden],[aria-hidden="true"]')).slice(0,20).map(e=>clean(e.innerText)).filter(Boolean)};
      case 'read_links': return {links:[...new Set([...doc.querySelectorAll('main a[href],body > a[href]')].slice(0,150).filter(a=>visible(a,doc)&&!a.closest('form,nav,aside,[contenteditable],dialog,[role="dialog"]')).map(a=>linkOrigin(a.getAttribute('href'),current)).filter(Boolean))].slice(0,40)};
      case 'inspect_forms': return {forms:[...doc.forms].slice(0,10).map(f=>({fields:[...f.elements].slice(0,40).map(e=>String(e.type||'').toLowerCase()).filter(t=>['text','email','url','search','tel','number','textarea','select-one','select-multiple','checkbox','radio','submit','button'].includes(t))}))};
      case 'read_page': return cmd.payload?.format==='semantic_v1'?semanticObservation(cmd,doc,current):pageText(doc);
      case 'inspect_fields': return inspectReport(doc);
      case 'verify_fields': return verifyFields(cmd,doc);
      case 'fill_batch': return {status:'approved_not_verified',fields:draftEntries(cmd,doc).map(x=>({...x.entry.meta,text:x.cmd.payload.text}))};
      case 'fill_field': return {status:'approved_not_verified',field:fillCandidate(cmd,doc).meta,text:cmd.payload.text};
      case 'navigate': return {navigation:'approved_not_verified',target:cmd.target};
      default: throw new Error('Unsupported command');
    }
  }
  // The socket is a wake-up hint only. All command data and results use the paired HTTPS API.
  const DEVICE='DEVICE_UUID';
  const TOPIC='WAKE_TOPIC';
  const ROOT=API.replace(/\/safari_commands_v06$/,'');
  const AUTO=new Set(['read_title','read_headings','read_links','read_page','inspect_forms','inspect_fields']);
  const uuid=()=>globalThis.crypto.randomUUID();
  const hasGM=name=>typeof GM!=='undefined'&&typeof GM[name]==='function';
  const page=()=>eligibleURL(location.href)===location.href?location.href:null;
  const knownOrigin=()=>{try{return [...ALLOWED].some(u=>new URL(u).origin===location.origin);}catch{return false;}};
  // Recovery is navigation only, never authorization to read a decorated URL.
  function cleanDestination(raw){
    try{
      const u=new URL(raw);
      if(u.protocol!=='https:'||u.username||u.password||u.port||privateHost(u.hostname))return null;
      const path=u.origin+u.pathname;
      const candidates=[path];
      if(u.pathname.endsWith('/index.html'))candidates.push(path.slice(0,-10));
      else if(!u.pathname.endsWith('/'))candidates.push(path+'/');
      return candidates.find(x=>x!==u.href&&ALLOWED.has(x)&&eligibleURL(x)===x)||null;
    }catch{return null;}
  }
  function urlBlock(){
    try{const u=new URL(location.href);if(u.search&&u.hash)return 'URL has query parameters and a fragment.';if(u.search)return 'URL has query parameters.';if(u.hash)return 'URL has a fragment.';if(eligibleURL(location.href)!==location.href)return 'URL path or format is not eligible.';}catch{}
    return 'URL not eligible.';
  }
  function connectionBlock(){
    if(!page())return urlBlock()+' Use the exact approved public page.';
    if(!ALLOWED.has(page())&&cleanDestination(location.href))return 'Use the approved URL shown by the recovery button.';
    if(!DYNAMIC&&!ALLOWED.has(page()))return 'URL is not in this installer allowlist.';
    if(document.visibilityState!=='visible')return 'Safari reports this tab is not visible. Return to the tab and try again.';
    const state=pageState(document);
    if(state==='challenge')return 'Verification page detected. No connection attempted.';
    if(state==='sensitive_form')return 'Password or one-time-code field detected. No connection attempted.';
    return '';
  }
  if(window.top!==window.self||privateHost(location.hostname)||(!page()&&!knownOrigin())||(!DYNAMIC&&!ALLOWED.has(page())&&!knownOrigin())||document.getElementById('iphone-browser-use-v060'))return;
  if(!/^[a-f0-9]{64}$/.test(PAIR)||!KEY.startsWith('sb_publishable_'))return;
  const host=document.createElement('div');host.id='iphone-browser-use-v060';
  host.style.cssText='position:fixed!important;bottom:calc(8px + env(safe-area-inset-bottom, 0px))!important;right:8px!important;width:min(310px,calc(100vw - 16px))!important;z-index:2147483647!important';
  const shadow=host.attachShadow({mode:'closed'}),panel=document.createElement('section');
  panel.style.cssText='background:#152b22;color:white;border-radius:12px;padding:10px;font:14px/1.4 system-ui;max-height:60vh;overflow:auto;box-shadow:0 4px 20px #0005';
  const title=document.createElement('strong');title.textContent='iPhoneBrowserUse 0.8.0';
  const message=document.createElement('div');message.setAttribute('role','status');message.style.cssText='margin:6px 0;overflow-wrap:anywhere';
  const preview=document.createElement('pre');preview.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;max-height:130px;overflow:auto;font:12px monospace';
  const mk=t=>{const b=document.createElement('button');b.textContent=t;b.style.cssText='display:block;width:100%;min-height:44px;margin-top:6px;border:0;border-radius:8px;background:#e0f7e7;color:#123324;font:600 14px system-ui;touch-action:manipulation';return b;};
  const start=mk('Connect & allow public reads'),approve=mk('Approve exact action'),skip=mk('Skip action'),stop=mk('Disconnect'),fold=mk('Minimize'),reopen=mk('Open clean approved URL'),newTab=mk('Approve & open new tab'),frontTab=mk('Approve & open foreground tab'),closeTab=mk('Disconnect & close this tab'),copyCheckpoint=mk('Copy session checkpoint');
  const sessionInfo=document.createElement('div');sessionInfo.style.cssText='font:11px/1.4 system-ui;overflow-wrap:anywhere;margin:6px 0';sessionInfo.hidden=true;
  const bgLabel=document.createElement('label'),bg=document.createElement('input');bg.type='checkbox';bgLabel.style.cssText='display:block;margin:8px 0;font:13px system-ui';bgLabel.append(bg,document.createTextNode(' Allow public reads in this tab while hidden (best effort)'));
  const style=document.createElement('style');style.textContent='[hidden]{display:none!important}button:disabled{opacity:.5}';
  panel.append(title,message,sessionInfo,preview,bgLabel,start,reopen,approve,newTab,frontTab,skip,stop,closeTab,copyCheckpoint,fold);shadow.append(style,panel);document.documentElement.append(host);
  approve.hidden=newTab.hidden=frontTab.hidden=skip.hidden=stop.hidden=closeTab.hidden=copyCheckpoint.hidden=true;preview.hidden=true;
  reopen.hidden=!cleanDestination(location.href)||!!page()&&ALLOWED.has(page());
  message.textContent=connectionBlock()||'Allow automatic read-only results on this exact public page for up to 10 minutes. Drafts and navigation require approval.';
  let checkpoint=null,active=null,epoch=0,busy=false,timer=null,socket=null,heartbeat=null,joined=false,lastFetch=0,pending=null,closed=false,folded=false,seq=0,joinTimer=null,heartbeatRef=null,failures=0,retryAt=0;
  // A checkpoint is metadata only; it never restores authorization or replays commands.
  function remember(c,status){
    if(!checkpoint||!active||checkpoint.session_id!==active.id)return;
    checkpoint.last_command_id=c.id;checkpoint.last_action=c.action;checkpoint.last_status=status;
  }
  const inFlight=new Set();
  function abortRequests(){for(const req of inFlight)try{req.abort?.();}catch{}inFlight.clear();}
  const headers=()=>({apikey:KEY,'x-bridge-pairing':PAIR,Accept:'application/json','Content-Type':'application/json',Prefer:'return=representation,missing=default'});
  async function api(method,path,body){
    const req=GM.xmlHttpRequest({method,url:ROOT+path,headers:headers(),timeout:12000,responseType:'text',... (body===undefined?{}:{data:JSON.stringify(body)})});
    inFlight.add(req);let watchdog;
    try{
      const r=await Promise.race([req,new Promise((_,reject)=>{watchdog=setTimeout(()=>{try{req.abort?.();}catch{}reject(Error('Relay request timed out'));},15000);})]);
      if(!r||r.status<200||r.status>=300){let code='';try{const v=JSON.parse(r?.responseText||'{}').code;if(typeof v==='string'&&/^[A-Z0-9]{5,10}$/.test(v))code=' ('+v+')';}catch{}throw Error('Relay HTTP '+(r?.status??'unknown')+code);}
      if(typeof r.responseText==='string'&&r.responseText.length>200000)throw Error('Oversized relay response');
      const data=r.responseText?JSON.parse(r.responseText):[];
      if(!Array.isArray(data))throw Error('Unexpected relay response');
      return data;
    }finally{clearTimeout(watchdog);inFlight.delete(req);}
  }
  const foreground=()=>document.visibilityState==='visible';
  const valid=(e)=>!closed&&active&&e===epoch&&Date.now()<active.until&&page()===active.target&&(foreground()||active.background);
  const interactive=e=>valid(e)&&foreground();
  function clearAction(){pending=null;preview.hidden=approve.hidden=newTab.hidden=frontTab.hidden=skip.hidden=true;preview.textContent='';}
  function closeSocket(){joined=false;clearTimeout(joinTimer);joinTimer=null;clearInterval(heartbeat);heartbeat=null;heartbeatRef=null;const ws=socket;socket=null;if(ws)try{ws.close();}catch{}}
  function signal(event){
    if(!joined||!socket||socket.readyState!==1)return;
    try{socket.send(JSON.stringify({topic:'realtime:'+TOPIC,event:'broadcast',payload:{type:'broadcast',event,payload:{}},ref:String(++seq),join_ref:'join'}));}catch{}
  }
  function connectSocket(e){
    if(!interactive(e)||socket||typeof WebSocket==='undefined')return;
    try{
      const ws=new WebSocket(ROOT.replace(/^https:/,'wss:').replace(/\/rest\/v1$/,'')+'/realtime/v1/websocket?apikey='+encodeURIComponent(KEY)+'&vsn=1.0.0');socket=ws;
      joinTimer=setTimeout(()=>{if(socket===ws&&!joined){closeSocket();schedule(e,0);}},5000);
      ws.onopen=()=>{if(socket!==ws||!valid(e)){ws.close();return;}ws.send(JSON.stringify({topic:'realtime:'+TOPIC,event:'phx_join',payload:{config:{broadcast:{ack:false,self:false},presence:{enabled:false},private:false}},ref:'join',join_ref:'join'}));heartbeat=setInterval(()=>{if(!valid(e)||socket!==ws||ws.readyState!==1)return;if(heartbeatRef){closeSocket();schedule(e,0);return;}heartbeatRef=String(++seq);try{ws.send(JSON.stringify({topic:'phoenix',event:'heartbeat',payload:{},ref:heartbeatRef,join_ref:null}));}catch{closeSocket();schedule(e,0);}},20000);};
      ws.onmessage=ev=>{
        if(socket!==ws||!valid(e)||typeof ev.data!=='string'||ev.data.length>2000)return;
        try{const m=JSON.parse(ev.data);if(m.topic==='phoenix'&&m.event==='phx_reply'&&m.ref===heartbeatRef){heartbeatRef=null;return;}if(m.topic!=='realtime:'+TOPIC)return;
          if(m.event==='phx_reply'&&m.ref==='join'&&m.payload?.status==='ok'){joined=true;clearTimeout(joinTimer);joinTimer=null;signal('connected');schedule(e,0);}
          if(m.event==='phx_error'||m.event==='phx_close'||(m.event==='phx_reply'&&m.ref==='join'&&m.payload?.status!=='ok')){closeSocket();schedule(e,0);return;}if(joined&&m.event==='broadcast'&&m.payload?.event==='wake')schedule(e,0);
        }catch{}
      };
      ws.onclose=()=>{if(socket===ws){closeSocket();schedule(e,0);}};
      ws.onerror=()=>{if(socket===ws){closeSocket();schedule(e,0);}};
    }catch{closeSocket();}
  }
  function schedule(e,delay){
    if(!valid(e)||busy){if(active&&e===epoch&&(Date.now()>=active.until||page()!==active.target))disconnect('Session expired or page changed.');return;}
    clearTimeout(timer);timer=setTimeout(()=>pump(e),Math.max(delay??(!foreground()?15000:failures?Math.min(15000,2500*2**Math.min(failures,3)):joined?10000:2500),Math.max(0,1000-(Date.now()-lastFetch)),Math.max(0,retryAt-Date.now())));
  }
  async function pulse(e){
    if(!valid(e))return false;
    const rows=await api('PATCH','/safari_sessions_v06?id=eq.'+active.id+'&state=eq.active&select=id',{last_seen:new Date().toISOString()});
    return valid(e)&&rows.length===1&&rows[0].id===active.id;
  }
  async function receipt(e,c,data){
    if(!valid(e)||(!foreground()&&!AUTO.has(c.action)))return false;
    // Bound bytes, not JS code units, before crossing the relay.
    if(new TextEncoder().encode(JSON.stringify(data)).length>11000)data={status:'result_too_large'};
    const rows=await api('PATCH','/safari_commands_v06?id=eq.'+c.id+'&session_id=eq.'+active.id+'&result=is.null&select=id',{result:data});
    if(!valid(e)||rows.length!==1||rows[0].id!==c.id)return false;
    remember(c,'receipt_recorded');signal('receipt');return true;
  }
  async function outcome(e,c,status){
    if(!interactive(e))return false;
    try{const rows=await api('PATCH','/safari_commands_v06?id=eq.'+c.id+'&session_id=eq.'+active.id+'&outcome=is.null&select=id',{outcome:{status}});if(!valid(e)||rows.length!==1||rows[0].id!==c.id)return false;remember(c,status);signal('receipt');return true;}catch{return false;}
  }
  async function pump(e){
    if(!valid(e)){if(active&&e===epoch&&(Date.now()>=active.until||page()!==active.target))disconnect('Session expired or page changed.');return;}
    if(busy)return;
    busy=true;lastFetch=Date.now();
    try{
      if(!await pulse(e)){if(valid(e))disconnect('Session closed by operator.');return;}
      if(pending){if(foreground()&&validate(pending.c,active.target)){failures=0;retryAt=0;return;}clearAction();message.textContent='Expired action cleared.';}
      const readFilter=foreground()?'':'&action=in.('+[...AUTO].join(',')+')';
      const rows=await api('GET','/safari_commands_v06?select=id,session_id,action,target,expires_at,payload,result&session_id=eq.'+active.id+'&result=is.null'+readFilter+'&order=created_at.asc,id.asc&limit=10');
      if(!valid(e))return;
      const cmds=selectCommands(rows,active.target).filter(c=>c.session_id===active.id);
      message.textContent=(!foreground()?'Background reads · best effort':joined?'Connected · WebSocket signals':'Connected · HTTPS fallback')+' · '+active.target;
      for(const c of cmds){
        if(!valid(e)||!validate(c,active.target))break;
        if(!foreground()&&!AUTO.has(c.action))continue;
        let data;
        try{data=snapshot(c,document,active.target);}catch{if(!await receipt(e,c,{status:'unavailable',reason:'Cannot safely preview this action on the current page.'}))break;continue;}
        if(AUTO.has(c.action)){
          if(!await receipt(e,c,data)){if(c.action==='read_page'&&c.payload?.format==='semantic_v1')observed=null;break;}
          message.textContent='Sent '+c.action+' · '+(!foreground()?'Background HTTPS':joined?'WebSocket signals':'HTTPS fallback');
        }else{
          const nodes=isDraft(c)?draftEntries(c,document).map(x=>x.entry.el):[];
          pending={c,data:JSON.stringify(data),nodes,e};preview.textContent=JSON.stringify(data,null,2);preview.hidden=approve.hidden=skip.hidden=folded;newTab.hidden=frontTab.hidden=folded||c.action!=='navigate'||!hasGM('openInTab');
          message.textContent='Review '+c.action+' · '+c.target;break;
        }
      }
      if(valid(e)){failures=0;retryAt=0;}
    }catch(err){if(valid(e)){observed=null;failures++;retryAt=Date.now()+Math.min(15000,2500*2**Math.min(failures,3));message.textContent='Relay: '+clean(err.message)+' · retrying';}}
    finally{busy=false;if(active)schedule(epoch);}
  }
  async function disconnect(reason){
    const prior=active;if(checkpoint&&prior&&checkpoint.session_id===prior.id)checkpoint.connection='disconnected_local';epoch++;active=null;abortRequests();clearTimeout(timer);closeSocket();clearAction();draftHistory.clear();observed=null;start.hidden=folded;start.disabled=false;bgLabel.hidden=folded;bg.disabled=false;stop.hidden=closeTab.hidden=sessionInfo.hidden=true;sessionInfo.textContent='';copyCheckpoint.hidden=folded||!checkpoint||!hasGM('setClipboard');message.textContent=reason;
    if(prior)try{await api('PATCH','/safari_sessions_v06?id=eq.'+prior.id+'&state=eq.active&select=id',{state:'closed'});}catch{}
  }
  reopen.addEventListener('click',ev=>{
    if(!ev.isTrusted||active||busy||closed||document.visibilityState!=='visible'||pageState(document)!=='ready')return;
    const dest=cleanDestination(location.href);if(dest)location.assign(dest);
  });
  start.addEventListener('click',async ev=>{
    if(!ev.isTrusted||active||busy||closed)return;
    const blocked=connectionBlock();if(blocked){message.textContent=blocked;reopen.hidden=!cleanDestination(location.href);return;}const target=page();
    if(!hasGM('xmlHttpRequest')){message.textContent='Userscripts network permission unavailable.';return;}
    let id;try{id=uuid();}catch{message.textContent='Secure browser UUID unavailable. No session created.';return;}
    start.disabled=true;bg.disabled=true;busy=true;failures=0;retryAt=0;const e=++epoch,background=bg.checked;
    try{
      const rows=await api('POST','/safari_sessions_v06?select=id,expires_at',{id,device_id:DEVICE,target});
      if(e!==epoch||closed||page()!==target||document.visibilityState!=='visible'||rows.length!==1||rows[0].id!==id){try{await api('PATCH','/safari_sessions_v06?id=eq.'+id+'&state=eq.active&select=id',{state:'closed'});}catch{}throw Error('Session could not be opened');}
      const until=Date.parse(rows[0].expires_at);
      if(!Number.isFinite(until)||until<=Date.now()||until>Date.now()+610000){try{await api('PATCH','/safari_sessions_v06?id=eq.'+id+'&state=eq.active&select=id',{state:'closed'});}catch{}throw Error('Invalid session expiry');}
      if(e!==epoch||closed||page()!==target||!foreground()){try{await api('PATCH','/safari_sessions_v06?id=eq.'+id+'&state=eq.active&select=id',{state:'closed'});}catch{}throw Error('Session could not be opened');}
      ALLOWED.add(target);active={id,target,until,background};checkpoint={version:'0.8.0',session_id:id,target,expires_at:new Date(until).toISOString(),background_reads:background,connection:'connected',last_command_id:null,last_action:null,last_status:null};
      start.hidden=true;bgLabel.hidden=true;reopen.hidden=true;stop.hidden=false;closeTab.hidden=folded||!hasGM('closeTab');sessionInfo.textContent='Session '+id+' · '+(background?'hidden reads allowed':'foreground only');sessionInfo.hidden=folded;copyCheckpoint.hidden=folded||!hasGM('setClipboard');message.textContent='Connected. Send commands from ChatGPT; public reads are automatic.';
      connectSocket(e);
    }catch(err){if(e===epoch){active=null;closeSocket();message.textContent='Connect failed: '+clean(err.message)+ (/\(23503\)/.test(err.message)?'. Exact URL or device registration was not found.':'. No session established; retry only on the approved public page.');}}
    finally{busy=false;start.disabled=false;if(!active)bg.disabled=false;if(valid(e))schedule(e,0);}
  });
  async function approveAction(ev,asTab=false,backgroundTab=true){
    if(!ev.isTrusted||busy||!pending||folded||!foreground())return;
    if(asTab&&(pending.c.action!=='navigate'||!hasGM('openInTab')))return;
    const p=pending,e=p.e;if(!interactive(e)||!validate(p.c,active.target)){clearAction();if(active)schedule(epoch,0);return;}
    busy=true;approve.disabled=newTab.disabled=frontTab.disabled=skip.disabled=true;let claimed=false;
    try{
      if(!previewUnchanged(p.c,document,active.target,p.data))throw Error('Preview changed');
      if(isDraft(p.c))checkDraftNodes(p.c,document,p.nodes);
      if(!await receipt(e,p.c,JSON.parse(p.data)))throw Error('No confirmed claim');claimed=true;
      if(!interactive(e))return;
      if(isDraft(p.c)){if(!previewUnchanged(p.c,document,active.target,p.data))throw Error('Field changed');applyBatch(p.c,document,p.nodes);const confirmed=await outcome(e,p.c,'inserted_locally');if(valid(e))message.textContent=confirmed?'Draft inserted. Review and submit manually.':'Draft inserted locally; outcome uncertain. Inspect the page.';}
      else if(p.c.action==='navigate'&&asTab){
        if(!interactive(e)||pageState(document)!=='ready'||!validate(p.c,active.target))throw Error('Page changed before opening tab');
        if(!await outcome(e,p.c,'new_tab_requested'))throw Error('New-tab request receipt not confirmed');
        if(!interactive(e)||pageState(document)!=='ready'||!validate(p.c,active.target))return;
        await GM.openInTab(p.c.target,backgroundTab);if(interactive(e))message.textContent='New tab requested. Open it and connect separately. Arrival not verified.';
      }
      else if(p.c.action==='navigate'){if(!await outcome(e,p.c,'navigation_requested'))throw Error('Navigation outcome not confirmed');if(interactive(e)&&pageState(document)==='ready'&&validate(p.c,active.target)){void disconnect('Navigating to approved destination.');location.assign(p.c.target);}}
      else{message.textContent='Receipt sent.';}
    }catch(err){if(valid(e)){if(claimed)await outcome(e,p.c,'failed_or_partial');if(valid(e))message.textContent='Action stopped: '+clean(err.message);}}
    finally{busy=false;approve.disabled=newTab.disabled=frontTab.disabled=skip.disabled=false;clearAction();if(active)schedule(epoch,0);}
  }
  approve.addEventListener('click',ev=>void approveAction(ev));
  newTab.addEventListener('click',ev=>void approveAction(ev,true));
  frontTab.addEventListener('click',ev=>void approveAction(ev,true,false));
  skip.addEventListener('click',async ev=>{
    if(!ev.isTrusted||busy||!pending||folded||!foreground())return;const p=pending;busy=true;try{await receipt(p.e,p.c,{status:'declined'});}catch{}finally{busy=false;clearAction();if(active)schedule(epoch,0);}
  });
  copyCheckpoint.addEventListener('click',async ev=>{
    if(!ev.isTrusted||folded||!foreground()||!checkpoint||!hasGM('setClipboard'))return;
    try{const ok=await GM.setClipboard(JSON.stringify(checkpoint,null,2),'text/plain');if(ok===false)throw Error('Clipboard denied');message.textContent='Checkpoint copied. Paste in a new chat to reconcile existing receipts; no consent is transferred.';}
    catch{message.textContent='Could not copy checkpoint. Record the session UUID manually.';}
  });
  stop.addEventListener('click',ev=>{if(ev.isTrusted)disconnect('Disconnected.');});
  // Only close the calling tab, with local consent. Never accept a remote tab ID.
  closeTab.addEventListener('click',async ev=>{
    if(!ev.isTrusted||busy||folded||!interactive(epoch)||!hasGM('closeTab'))return;
    if(!window.confirm('Disconnect and close this Safari tab? Unsaved changes may be lost.'))return;
    if(!interactive(epoch))return;
    const target=active.target;busy=true;
    try{void disconnect('Disconnected. Closing this tab.');if(foreground()&&page()===target)await GM.closeTab();}
    catch{message.textContent='Disconnected. Close this tab manually.';}
    finally{busy=false;}
  });
  fold.addEventListener('click',ev=>{if(!ev.isTrusted)return;folded=!folded;message.hidden=folded;preview.hidden=folded||!pending;approve.hidden=skip.hidden=folded||!pending;newTab.hidden=frontTab.hidden=folded||!pending||pending.c.action!=='navigate'||!hasGM('openInTab');sessionInfo.hidden=folded||!active;copyCheckpoint.hidden=folded||!checkpoint||!hasGM('setClipboard');closeTab.hidden=folded||!active||!hasGM('closeTab');bgLabel.hidden=folded||!!active;start.hidden=folded||!!active;reopen.hidden=folded||!!active||!cleanDestination(location.href);stop.hidden=!active;fold.textContent=folded?'Open bridge':'Minimize';});
  document.addEventListener('visibilitychange',()=>{
    if(!active)return;
    if(document.visibilityState!=='visible'){clearTimeout(timer);closeSocket();clearAction();epoch++;abortRequests();message.textContent=active.background?'Background public reads enabled; iOS may suspend this tab.':'Paused while Safari is hidden.';if(active.background)schedule(epoch,15000);}
    else if(Date.now()<active.until&&page()===active.target){clearTimeout(timer);abortRequests();const e=++epoch;connectSocket(e);schedule(e,0);}
    else disconnect('Session expired or page changed.');
  });
  window.addEventListener('pagehide',()=>{closed=true;disconnect('Page closed.');});
  window.addEventListener('pageshow',e=>{if(e.persisted){closed=false;message.textContent='Connect again to resume after page restore.';}});
})();
