// ==UserScript==
// @name iPhoneBrowserUse — approval-only public page assistant
// @namespace safari-bridge.local
// @version 0.5.1
// @description Review public page text and project listing drafts. No automatic submissions.
// @match https://example.org/*
// @grant GM.xmlHttpRequest
// @connect PROJECT_REF.supabase.co
// @inject-into content
// @run-at document-end
// @noframes
// ==/UserScript==
(() => {
  'use strict';
  const API = 'https://PROJECT_REF.supabase.co/rest/v1/safari_commands_v05';
  const KEY = 'PUBLISHABLE_KEY';
  const PAIR = 'PRIVATE_PAIRING_TOKEN';
  const ALLOWED = new Set(['https://example.org/','https://example.org/about/']);
  const DYNAMIC = false; // Installer may explicitly opt into per-page activation.
  const ACTIONS = new Set(['read_title','read_headings','read_links','inspect_forms','read_page','inspect_fields','fill_field','fill_batch','verify_fields','navigate']);
  const clean = s => String(s || '').replace(/\s+/g,' ').trim().slice(0,200);
  function eligibleURL(raw) {
    try {
      const u=new URL(raw);
      if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||!u.hostname.includes('.')||/^[\d.]+$/.test(u.hostname)||u.hostname.includes(':')||/(?:^|\.)(?:local|localhost|internal|onion|test|invalid)$/.test(u.hostname))return null;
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
    return exactKeys(p,keys)&&Number.isInteger(p.form)&&p.form>=0&&p.form<11&&Number.isInteger(p.field)&&p.field>=0&&p.field<40&&typeof p.label==='string'&&p.label.length<=100&&projectLabel.test(p.label)&&['text','url','textarea'].includes(p.type)&&(!withText||safeText(p.text,p.type));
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
    return exactKeys(p,[]);
  }
  function visible(el,doc) {
    if(!el||!el.isConnected||el.closest('[hidden],[inert],[aria-hidden="true"],[contenteditable="true"]')||!el.getClientRects().length)return false;
    const style=doc.defaultView.getComputedStyle(el);
    return style.visibility==='visible'&&style.display!=='none'&&style.opacity!=='0';
  }
  function fieldAt(doc,formIndex,fieldIndex) {
    const form=doc.forms[formIndex], el=formIndex===10?Array.from(doc.querySelectorAll('input,textarea')).filter(e=>!e.form).slice(0,40)[fieldIndex]:form?.elements[fieldIndex];
    if(!el||(formIndex!==10&&!form)||pageState(doc)!=='ready'||form?.querySelector('input[type="password"],input[autocomplete*="password"],input[autocomplete="one-time-code"]')||!visible(el,doc)||el.disabled||el.readOnly||el.matches(':disabled'))return null;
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
  function fillCandidate(cmd,doc) {
    const p=cmd.payload, entry=fieldAt(doc,p.form,p.field);
    if(!entry||entry.meta.label!==p.label||entry.meta.type!==p.type||entry.el.value!==''||!safeText(p.text,p.type)||(entry.el.maxLength>=0&&p.text.length>entry.el.maxLength))throw new Error('Field unavailable, changed, already filled or too short. Inspect again.');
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
  function validate(cmd, current, now = Date.now()) {
    return !!cmd && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(cmd.id) && ACTIONS.has(cmd.action) && ALLOWED.has(cmd.target) && ALLOWED.has(current) && (cmd.action === 'navigate' || cmd.target === current) && validPayload(cmd,current) && cmd.result === null && Date.parse(cmd.expires_at)>now && Date.parse(cmd.expires_at)<=now+3600000;
  }
  function selectCommands(rows, current, now = Date.now()) {
    return Array.isArray(rows) ? rows.filter(c => validate(c,current,now)).slice(0,20) : [];
  }
  function previewUnchanged(cmd, doc, current, original, now = Date.now()) {
    return validate(cmd,current,now) && JSON.stringify(snapshot(cmd,doc,current)) === original;
  }
  function snapshot(cmd, doc, current) {
    const state=pageState(doc);
    if(state!=='ready'){if(isDraft(cmd))throw new Error('Page requires manual attention. No draft inserted.');return {status:state};}
    switch(cmd.action) {
      case 'read_title': return {title:clean(doc.title)};
      case 'read_headings': return {headings:[...doc.querySelectorAll('main h1,main h2,main h3,body > h1,body > h2')].filter(e=>visible(e,doc)&&!e.closest('form,[contenteditable],[hidden],dialog,[role="dialog"]')).slice(0,20).map(e=>clean(e.textContent))};
      case 'read_links': return {links:[...new Set([...doc.querySelectorAll('main a[href],body > a[href]')].slice(0,150).map(a=>linkOrigin(a.getAttribute('href'),current)).filter(Boolean))].slice(0,40)};
      case 'inspect_forms': return {forms:[...doc.forms].slice(0,10).map(f=>({fields:[...f.elements].slice(0,40).map(e=>String(e.type||'').toLowerCase()).filter(t=>['text','email','url','search','tel','number','textarea','select-one','select-multiple','checkbox','radio','submit','button'].includes(t))}))};
      case 'read_page': return pageText(doc);
      case 'inspect_fields': return inspectReport(doc);
      case 'verify_fields': return verifyFields(cmd,doc);
      case 'fill_batch': return {status:'approved_not_verified',fields:draftEntries(cmd,doc).map(x=>({...x.entry.meta,text:x.cmd.payload.text}))};
      case 'fill_field': return {status:'approved_not_verified',field:fillCandidate(cmd,doc).meta,text:cmd.payload.text};
      case 'navigate': return {navigation:'approved_not_verified',target:cmd.target};
      default: throw new Error('Unsupported command');
    }
  }
  // Export pure helpers only in Node's test environment; no runtime page API.
  if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') { module.exports={publicPage,linkOrigin,validate,snapshot,selectCommands,previewUnchanged,validPayload,safeText,fieldAt,inspectFields,fillCandidate,applyDraft,pageText,pageState,inspectReport,eligibleURL,groupPayload,applyBatch,draftEntries,verifyFields}; return; }
  const currentPage=()=>eligibleURL(location.href)===location.href?publicPage(location.href):null;
  const newPage=DYNAMIC?eligibleURL(location.href):null;
  if (window.top !== window.self || (!currentPage()&&!newPage) || document.getElementById('iphone-browser-use-v050')) return;
  if (!/^[a-f0-9]{64}$/.test(PAIR) || !KEY.startsWith('sb_publishable_')) return;
  const host=document.createElement('div'); host.id='iphone-browser-use-v050';
  host.style.cssText='position:fixed!important;bottom:calc(12px + env(safe-area-inset-bottom, 0px))!important;right:8px!important;left:auto!important;width:min(340px,calc(100vw - 16px))!important;z-index:2147483647!important;pointer-events:auto!important';
  const root=host.attachShadow({mode:'closed'}), panel=document.createElement('div');
  panel.style.cssText='max-width:340px;max-height:65vh;overflow:auto;margin:auto;padding:10px;border-radius:12px;background:#152b22;color:white;font:15px/1.4 system-ui;box-shadow:0 4px 18px #0005';
  const msg=document.createElement('div'), preview=document.createElement('pre'), list=document.createElement('select');
  list.style.cssText='display:block;width:100%;margin-top:8px;padding:10px;font:14px system-ui;color:#123324;background:white;border-radius:8px';list.hidden=true;
  const label=document.createElement('div');label.textContent='iPhoneBrowserUse v0.5.1';label.style.cssText='font-weight:700;margin-bottom:6px';
  preview.style.cssText='max-height:130px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font:12px monospace';
  const makeButton=t=>{const b=document.createElement('button');b.textContent=t;b.style.cssText='display:block;width:100%;margin-top:8px;min-height:44px;padding:8px;border:0;border-radius:8px;background:#e0f7e7;color:#123324;font:600 15px system-ui;touch-action:manipulation;pointer-events:auto';return b;};
  const live=makeButton('Start live command reception'), activate=makeButton('Approve this public page'), check=makeButton('Check for commands'), approve=makeButton('Approve exact preview'), cancel=makeButton('Cancel preview'), minimize=makeButton('Minimize'), stop=makeButton('Stop / close'); approve.disabled=true;cancel.hidden=true;
  msg.textContent='Public pages only. Page data is not sent until approval.'; panel.append(label,msg,activate,live,list,preview,check,approve,cancel,minimize,stop);const style=document.createElement('style');style.textContent='[hidden]{display:none!important}button:disabled{opacity:.55;cursor:not-allowed}';root.append(style,panel);(document.body||document.documentElement).append(host);
  let halted=false, busy=false, pending=null, shown=null, page=null, pendingNode=null, candidates=[], minimized=false;
  let sessionUntil=0, sessionPage=null, sessionTimer=null;
  const endSession=()=>{sessionUntil=0;sessionPage=null;clearTimeout(sessionTimer);sessionTimer=null;live.textContent='Start live command reception';};
  const scheduleSession=()=>{
    clearTimeout(sessionTimer);
    if(!sessionUntil)return;
    if(halted||Date.now()>=sessionUntil||document.visibilityState!=='visible'||currentPage()!==sessionPage){endSession();return;}
    sessionTimer=setTimeout(async()=>{
      if(!sessionUntil||halted||Date.now()>=sessionUntil||document.visibilityState!=='visible'||currentPage()!==sessionPage){endSession();return;}
      if(!pending&&!busy&&!minimized)await checkCommands(true);
      scheduleSession();
    },3000);
  };
  live.addEventListener('click',e=>{
    if(!e.isTrusted||halted)return;
    if(sessionUntil){endSession();msg.textContent='Live reception stopped.';return;}
    const current=currentPage();
    if(!current||pageState(document)!=='ready'||document.visibilityState!=='visible'){msg.textContent='Approve an exact public page before starting.';return;}
    sessionPage=current;sessionUntil=Date.now()+300000;live.textContent='Stop live reception';
    msg.textContent='Live reception for 5 minutes while this page is visible. Every command still requires approval.';
    scheduleSession();
  });
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')endSession();});
  window.addEventListener('pagehide',endSession);
  const lockedPage=newPage&&!ALLOWED.has(newPage)?newPage:null;
  activate.hidden=!lockedPage;check.disabled=!!lockedPage;
  msg.setAttribute('role','status');msg.setAttribute('aria-live','polite');list.setAttribute('aria-label','Available commands');
  if(lockedPage)msg.textContent='Approve only if this exact page is public: '+lockedPage;
  activate.addEventListener('click',e=>{if(!e.isTrusted||halted||busy||eligibleURL(location.href)!==lockedPage||pageState(document)!=='ready')return;ALLOWED.add(lockedPage);activate.hidden=true;check.disabled=false;msg.textContent='Page approved for this load only. Check for commands.';});
  function clearPreview(){pending=null;shown=null;page=null;pendingNode=null;preview.textContent='';approve.disabled=true;cancel.hidden=true;}
  function showCandidate(index){clearPreview();try{const current=currentPage(),cmd=candidates[index];if(!validate(cmd,current)){msg.textContent='Command expired or page changed. Check again.';return;}if(isDraft(cmd)){if(location.href!==cmd.target)throw new Error('Open the exact approved URL without query or fragment.');pendingNode=draftEntries(cmd,document).map(x=>x.entry.el);}const data=snapshot(cmd,document,current);pending=cmd;shown=JSON.stringify(data);page=current;preview.textContent=JSON.stringify(data,null,2);msg.textContent=cmd.action+' — '+cmd.target+' — review exact preview before approval.';if(data.status==='challenge')msg.textContent='Security challenge detected. Minimize and complete verification yourself, or skip this site. You can send this status.';
    else if(data.status==='sensitive_form')msg.textContent='Login or sensitive form detected. No page data extracted.';
    else if(['unsupported_fields','no_eligible_fields'].includes(data.status))msg.textContent='No eligible project fields. Wait for the form to load, then check again. Some controls require manual entry.';
    approve.textContent=isDraft(cmd)?'Approve and insert text (no submit)':'Approve exact preview';approve.disabled=false;cancel.hidden=false;}catch(err){clearPreview();msg.textContent='Cannot preview: '+clean(err.message);}}
  const request=async(method,query,data)=>{
    const headers={apikey:KEY,'x-bridge-pairing':PAIR,Accept:'application/json'};
    if(method==='PATCH'){headers['Content-Type']='application/json';headers.Prefer='return=representation';}
    const r=await GM.xmlHttpRequest({method,url:API+query,headers,timeout:15000,responseType:'text',anonymous:true,...(data===undefined?{}:{data:JSON.stringify(data)})});
    if(!r||r.status<200||r.status>=300)throw new Error('Relay HTTP '+(r?.status??'unknown'));return JSON.parse(r.responseText);
  };
  function waitForFields(doc,limit=1400) {
    if(pageState(doc)!=='ready'||inspectFields(doc).length||typeof MutationObserver==='undefined')return Promise.resolve();
    return new Promise(resolve=>{
      let observer,timer,done=false;
      const finish=()=>{if(done)return;done=true;observer?.disconnect();clearTimeout(timer);resolve();};
      observer=new MutationObserver(()=>{if(halted||pageState(doc)!=='ready'||inspectFields(doc).length)finish();});
      observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','disabled','aria-label','aria-labelledby','placeholder','type','class','style']});
      timer=setTimeout(finish,limit);
    });
  }
  list.addEventListener('change',e=>{if(e.isTrusted&&!busy&&!halted)showCandidate(Number(list.value));});
  cancel.addEventListener('click',e=>{if(!e.isTrusted||halted||busy)return;clearPreview();list.hidden=true;candidates=[];msg.textContent='Preview cancelled. Nothing sent.';});
  minimize.addEventListener('click',e=>{if(!e.isTrusted||halted||busy)return;minimized=!minimized;clearPreview();candidates=[];list.hidden=true;for(const el of [msg,preview,check,approve,stop,live])el.hidden=minimized;if(minimized)endSession();activate.hidden=minimized||!lockedPage||ALLOWED.has(lockedPage);minimize.textContent=minimized?'Open iPhoneBrowserUse':'Minimize';if(!minimized)msg.textContent='Check for a command to begin.';});
  stop.addEventListener('click',e=>{if(!e.isTrusted)return;endSession();halted=true;pending=null;shown=null;draftHistory.clear();host.remove();});
  async function checkCommands(auto=false){
    if(halted||busy||(auto&&(!sessionUntil||pending||currentPage()!==sessionPage)))return;busy=true;check.disabled=true;list.disabled=true;list.hidden=true;clearPreview();candidates=[];
    try {
      if(typeof GM==='undefined'||typeof GM.xmlHttpRequest!=='function')throw new Error('Userscripts network permission unavailable');
      const current=currentPage();if(!current)throw new Error('Page not approved');
      const base='?select=id,action,target,expires_at,payload,result&result=is.null&order=created_at.asc&limit=20';
      const direct=await request('GET',base+'&target=eq.'+encodeURIComponent(current));
      if(halted||(auto&&(!sessionUntil||currentPage()!==sessionPage)))return;
      const nav=await request('GET',base+'&action=eq.navigate');
      if(halted||(auto&&(!sessionUntil||currentPage()!==sessionPage)))return;
      const rows=[...new Map([...direct,...nav].map(c=>[c.id,c])).values()];if(halted)return;
      candidates=selectCommands(rows,current);if(!candidates.length){msg.textContent=auto?'Live reception active. No command for this page yet.':'No valid command for this page. Ask ChatGPT to queue one.';return;}
      list.replaceChildren();candidates.forEach((cmd,i)=>{const option=document.createElement('option');option.value=String(i);option.textContent=cmd.action+' · '+cmd.target;list.append(option);});list.value='0';list.hidden=candidates.length<2;if(candidates[0].action==='inspect_fields')await waitForFields(document);if(!halted&&(!auto||(sessionUntil&&currentPage()===sessionPage)))showCandidate(0);
    }catch(err){if(!halted)msg.textContent='Check failed: '+clean(err.message);if(auto)endSession();}finally{busy=false;if(!halted){check.disabled=!!lockedPage&&!ALLOWED.has(lockedPage);list.disabled=false;}}
  }
  check.addEventListener('click',e=>{if(e.isTrusted)checkCommands();});
  approve.addEventListener('click',async e=>{
    if(!e.isTrusted||halted||busy||!pending||approve.disabled)return;busy=true;approve.disabled=true;check.disabled=true;
    const cmd=pending, data=shown, expectedNode=pendingNode;pending=null;shown=null;cancel.hidden=true;list.hidden=true;list.disabled=true;candidates=[];
    try {
      if(currentPage()!==page||!previewUnchanged(cmd,document,page,data))throw new Error('Page or preview changed; check again');
      if(isDraft(cmd)){if(location.href!==cmd.target)throw new Error('Page changed. Check again.');checkDraftNodes(cmd,document,expectedNode);}
      if(halted)return;
      const rows=await request('PATCH','?id=eq.'+encodeURIComponent(cmd.id)+'&result=is.null&select=id,result',{result:JSON.parse(data)});
      if(halted)return;if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==cmd.id)throw new Error('No new receipt; check with ChatGPT');
      msg.textContent='Receipt sent. Ask ChatGPT to verify.';preview.textContent='';
      if(isDraft(cmd)){if(location.href!==cmd.target||!validate(cmd,page)||!previewUnchanged(cmd,document,page,data))throw new Error('Approved receipt stored, but field changed or expired; no text inserted.');applyBatch(cmd,document,expectedNode);msg.textContent='Text inserted locally. Check the field and submit manually if correct. No submit was triggered.';}

      if(cmd.action==='navigate'&&pageState(document)==='ready'&&currentPage()===page&&validate(cmd,page))location.assign(cmd.target);
    }catch(err){if(!halted)msg.textContent='Approval failed: '+clean(err.message);}finally{busy=false;if(!halted){check.disabled=false;list.disabled=false;}}
  });
})();
