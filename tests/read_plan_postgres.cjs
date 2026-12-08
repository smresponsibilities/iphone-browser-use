'use strict';
// Run only against the disposable CI PostgreSQL container, never production.
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {plan,enqueueSQL,receiptSQL,reconcile}=require('../tools/read_plan.cjs');
const p={run_id:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',session_id:'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',device_id:'11111111-1111-4111-8111-111111111111',target:'https://example.org/',profile:'research'};
function sql(s){return execFileSync('docker',['exec','-i','bridge-test-db','psql','-U','postgres','-Atq','-v','ON_ERROR_STOP=1'],{input:s,encoding:'utf8'}).trim();}
function json(s){return JSON.parse(sql("select coalesce(jsonb_agg(q),'[]'::jsonb) from ("+s.trim().replace(/;$/,'')+") q;"));}
function enqueue(p){return sql(enqueueSQL(p)).split('|').map(Number);}
sql("insert into public.safari_sessions_v06(id,device_id,target) values ('"+p.session_id+"','"+p.device_id+"','"+p.target+"');");
assert.deepEqual(enqueue(p),[1,0,0,4,4]);
assert.deepEqual(enqueue(p),[1,4,0,0,4]);
assert.equal(reconcile(p,json(receiptSQL(p))).state,'await_receipts');
const result={read_title:{title:'Public fixture'},read_headings:{headings:['Fixture']},read_links:{links:[]},read_page:{text:['Fixture']}};
for(const s of plan(p).steps)sql("update public.safari_commands_v06 set result='"+JSON.stringify(result[s.action])+"'::jsonb where id='"+s.id+"';");
assert.equal(reconcile(p,json(receiptSQL(p))).state,'complete');
const bad={...p,run_id:'dddddddd-dddd-4ddd-dddd-dddddddddddd',device_id:'22222222-2222-4222-8222-222222222222'};
assert.deepEqual(enqueue(bad),[0,0,0,0,4]);
const partial={...p,run_id:'eeeeeeee-eeee-4eee-eeee-eeeeeeeeeeee'};
const first=plan(partial).steps[0];sql("insert into public.safari_commands_v06(id,session_id,action,target) values ('"+first.id+"','"+p.session_id+"','"+first.action+"','"+p.target+"');");
assert.deepEqual(enqueue(partial),[1,1,0,0,4]);assert.equal(reconcile(partial,json(receiptSQL(partial))).state,'needs_review');
const semantic={...p,profile:'semantic'};
assert.deepEqual(enqueue(semantic),[1,0,0,1,1]);assert.deepEqual(enqueue(semantic),[1,1,0,0,1]);
const observed=plan(semantic).steps[0];
assert.equal(sql("select payload->>'format' from public.safari_commands_v06 where id='"+observed.id+"'"),'semantic_v1');
assert.equal(reconcile(semantic,json(receiptSQL(semantic))).state,'await_receipts');
const observation={format:'semantic_v1',observation_id:observed.id,expires_at:new Date().toISOString(),target:p.target,title:'Fixture',headings:[],links:[],fields:[]};
sql("update public.safari_commands_v06 set result='"+JSON.stringify(observation)+"'::jsonb where id='"+observed.id+"';");
assert.equal(reconcile(semantic,json(receiptSQL(semantic))).state,'complete');
console.log('PASS semantic plan and legacy plan coexist without ID collision or schema migration');
sql("update public.safari_sessions_v06 set state='closed' where id='"+p.session_id+"';");
assert.deepEqual(enqueue({...p,run_id:'ffffffff-ffff-4fff-afff-ffffffffffff'}),[0,0,0,0,4]);
console.log('PASS real PostgreSQL: bounded enqueue, duplicate suppression, receipt reconciliation, wrong device, partial plan and revocation');
