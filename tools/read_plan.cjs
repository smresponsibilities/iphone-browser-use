'use strict';
// Offline operator-side planner. No networking, credentials, eval, or browser actions.
const crypto=require('node:crypto');
const fs=require('node:fs');
const PROFILES=Object.freeze({
  research:Object.freeze(['read_title','read_headings','read_page','read_links']),
  forms:Object.freeze(['read_title','inspect_forms','inspect_fields']),
  semantic:Object.freeze(['read_page'])
});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function validID(x){return typeof x==='string'&&uuid.test(x);}
function targetOK(x){
  if(typeof x!=='string'||x.length>500||!/^https:\/\/[A-Za-z0-9.-]+\/[-A-Za-z0-9/_]*$/.test(x))return false;
  try{
    const u=new URL(x);
    return u.href===x&&u.hostname.includes('.')&&!/^\d|^\[/.test(u.hostname)&&
      !/(^|\.)(localhost|local|internal|test|invalid|example|onion)$/.test(u.hostname)&&
      !/(^|\.)(chatgpt\.com|openai\.com|accounts\.google\.com|mail\.google\.com)$/.test(u.hostname)&&
      !/(^|[./_-])(login|signin|sign-in|account|accounts|auth|oauth|admin|checkout|payment|bank|password|reset|verify)([./_-]|$)/i.test(u.hostname+u.pathname);
  }catch{return false;}
}
function keys(x,expected){return x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===expected.length&&expected.every(k=>Object.hasOwn(x,k));}
function idFor(run,session,target,action){
  const b=crypto.createHash('sha256').update(JSON.stringify(['iphone-browser-use-read-plan-v1',run,session,target,action])).digest().subarray(0,16);
  b[6]=(b[6]&15)|128;b[8]=(b[8]&63)|128;
  const h=b.toString('hex');return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}
function plan(input){
  if(!keys(input,['run_id','session_id','device_id','target','profile'])||
    ![input.run_id,input.session_id,input.device_id].every(validID)||!targetOK(input.target)||
    !Object.hasOwn(PROFILES,input.profile))throw Error('Invalid plan: use an exact approved public URL and explicit UUIDs/profile');
  return {...input,steps:PROFILES[input.profile].map(action=>({id:idFor(input.run_id,input.session_id,input.target,input.profile==='semantic'?'read_page:semantic_v1':action),action}))};
}
const q=x=>"'"+x+"'";
function wanted(p){return 'wanted(id,action,payload) as (values '+p.steps.map(s=>'('+q(s.id)+'::uuid,'+q(s.action)+'::text,'+q(p.profile==='semantic'?JSON.stringify({format:'semantic_v1'}):'{}')+'::jsonb)').join(',')+')';}
function identity(p,c='c'){return c+'.session_id='+q(p.session_id)+'::uuid and '+c+'.target='+q(p.target)+' and '+c+'.payload=w.payload and '+c+'.action=w.action';}
function enqueueSQL(input){
  const p=plan(input);
  return [
    'with '+wanted(p)+',',
    'eligible as (select id,target,expires_at from public.safari_sessions_v06 where id='+q(p.session_id)+'::uuid and device_id='+q(p.device_id)+'::uuid and target='+q(p.target)+" and state='active' and expires_at>now()+interval '20 seconds' and last_seen>now()-interval '45 seconds'),",
    'existing as (select c.id,('+identity(p)+') as matches from wanted w join public.safari_commands_v06 c on c.id=w.id),',
    // Never automatically fill a partially observed plan. Retry the exact batch only after reconciliation.
    'inserted as (insert into public.safari_commands_v06(id,session_id,action,target,expires_at,payload)',
    "select w.id,s.id,w.action,s.target,least(s.expires_at,now()+interval '2 minutes'),w.payload from wanted w cross join eligible s",
    'where not exists(select 1 from existing) on conflict(id) do nothing returning id)',
    'select (select count(*) from eligible)::int as eligible, (select count(*) from existing)::int as existing,',
    '(select count(*) from existing where not matches)::int as conflicts, (select count(*) from inserted)::int as inserted, '+p.steps.length+' as expected;'
  ].join('\n');
}
function receiptSQL(input){
  const p=plan(input);
  return [
    'with '+wanted(p),
    'select w.id,w.action,case when c.id is null then false else true end as present,',
    'coalesce(('+identity(p)+' and s.device_id='+q(p.device_id)+'::uuid),false) as matches,',
    'case when '+identity(p)+' and s.device_id='+q(p.device_id)+'::uuid then c.result else null end as result,',
    'coalesce(c.expires_at>now(),false) as unexpired,',
    "coalesce(s.state='active' and s.expires_at>now() and s.last_seen>now()-interval '45 seconds',false) as session_live",
    'from wanted w left join public.safari_commands_v06 c on c.id=w.id',
    'left join public.safari_sessions_v06 s on s.id=c.session_id order by w.action;'
  ].join('\n');
}
const stringArray=(x,n)=>Array.isArray(x)&&x.length<=n&&x.every(v=>typeof v==='string'&&v.length<=2000);
const fieldMeta=f=>keys(f,['form','field','label','type'])&&Number.isInteger(f.form)&&f.form>=0&&f.form<=10&&Number.isInteger(f.field)&&f.field>=0&&f.field<40&&typeof f.label==='string'&&f.label.length<=200&&typeof f.type==='string'&&f.type.length<=30;
function semanticValid(r,id,target){
  if(!keys(r,['format','observation_id','expires_at','target','title','headings','links','fields'])||
    r.format!=='semantic_v1'||r.observation_id!==id||r.target!==target||!Number.isFinite(Date.parse(r.expires_at))||
    typeof r.title!=='string'||r.title.length>100||!Array.isArray(r.headings)||r.headings.length>12||
    !Array.isArray(r.links)||r.links.length>12||!Array.isArray(r.fields)||r.fields.length>12)return false;
  const bounded=(x,n)=>typeof x==='string'&&x.length>0&&x.length<=n;
  return r.headings.every(h=>keys(h,['level','name'])&&[1,2,3].includes(h.level)&&bounded(h.name,100))&&
    r.links.every(l=>keys(l,['name','url','approved_destination'])&&bounded(l.name,80)&&bounded(l.url,200)&&targetOK(l.url)&&typeof l.approved_destination==='boolean'&&
      (l.approved_destination||new URL(l.url).origin+'/'===l.url))&&
    r.fields.every((f,i)=>keys(f,['ref','form','field','label','type'])&&f.ref==='f'+(i+1)&&fieldMeta({form:f.form,field:f.field,label:f.label,type:f.type})&&['text','url','textarea'].includes(f.type))&&
    new Set(r.fields.map(f=>f.form+':'+f.field)).size===r.fields.length;
}
function receiptKind(action,r,p,id){
  if(!r||typeof r!=='object'||Array.isArray(r)||Buffer.byteLength(JSON.stringify(r),'utf8')>12000)return 'invalid_result';
  if(Object.hasOwn(r,'status')&&!(action==='inspect_fields'&&['ready','unsupported_fields','no_eligible_fields'].includes(r.status)))return 'blocked';
  const ok=action==='read_title'?keys(r,['title'])&&typeof r.title==='string':
    action==='read_headings'?keys(r,['headings'])&&stringArray(r.headings,20):
    action==='read_links'?keys(r,['links'])&&stringArray(r.links,40):
    action==='read_page'?(p.profile==='semantic'?semanticValid(r,id,p.target):keys(r,['text'])&&stringArray(r.text,25)):
    action==='inspect_forms'?keys(r,['forms'])&&Array.isArray(r.forms)&&r.forms.length<=10&&r.forms.every(f=>keys(f,['fields'])&&stringArray(f.fields,40)):
    action==='inspect_fields'?keys(r,['status','fields','forms','nativeControls'])&&Array.isArray(r.fields)&&r.fields.length<=40&&r.fields.every(fieldMeta)&&Number.isInteger(r.forms)&&r.forms>=0&&r.forms<=100&&Number.isInteger(r.nativeControls)&&r.nativeControls>=0&&r.nativeControls<=500:false;
  return ok?'received':'invalid_result';
}
function reconcile(input,rows){
  const p=plan(input),expected=new Map(p.steps.map(s=>[s.id,s.action]));
  if(!Array.isArray(rows)||rows.length!==expected.size)throw Error('Incomplete receipt query; reconcile again, do not enqueue');
  const seen=new Set(),steps=[];
  for(const r of rows){
    if(!r||!expected.has(r.id)||seen.has(r.id)||expected.get(r.id)!==r.action||
      !['present','matches','unexpired','session_live'].every(k=>typeof r[k]==='boolean'))throw Error('Unexpected receipt identity');
    seen.add(r.id);
    let status;
    if(!r.present)status='missing';
    else if(!r.matches)status='identity_conflict';
    else if(r.result!==null)status=receiptKind(r.action,r.result,p,r.id);
    else if(!r.unexpired)status='expired_without_receipt';
    else if(!r.session_live)status='session_not_live';
    else status='pending';
    // Page-derived text never becomes a command, plan, instruction, URL or checkpoint.
    steps.push({id:r.id,action:r.action,status});
  }
  const states=steps.map(s=>s.status);
  const state=states.every(s=>s==='received')?'complete':
    states.every(s=>s==='missing')?'not_enqueued':
    states.some(s=>!['received','pending'].includes(s))?'needs_review':'await_receipts';
  return {run_id:p.run_id,session_id:p.session_id,device_id:p.device_id,target:p.target,profile:p.profile,state,steps};
}
module.exports={plan,enqueueSQL,receiptSQL,reconcile};
if(require.main===module){
  try{
    const [cmd,file,receiptFile]=process.argv.slice(2);
    const input=JSON.parse(fs.readFileSync(file,'utf8'));
    if(cmd==='plan')console.log(JSON.stringify(plan(input),null,2));
    else if(cmd==='enqueue')console.log(enqueueSQL(input));
    else if(cmd==='receipts')console.log(receiptSQL(input));
    else if(cmd==='reconcile')console.log(JSON.stringify(reconcile(input,JSON.parse(fs.readFileSync(receiptFile,'utf8'))),null,2));
    else throw Error('Use plan, enqueue, receipts, or reconcile');
  }catch(e){console.error(e.message);process.exitCode=1;}
}
