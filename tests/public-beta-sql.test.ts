import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const A='aaaaaaaa-0000-0000-0000-000000000001',B='bbbbbbbb-0000-0000-0000-000000000002';
let db:PGlite;
const sql=(name:string)=>readFileSync(resolve(__dirname,'../supabase/migrations',name),'utf8');
beforeAll(async()=>{
  db=new PGlite();
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
    create schema auth;create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema public,auth to authenticated,anon,service_role;
    grant execute on function auth.uid() to authenticated;
    insert into auth.users values ('${A}'),('${B}');`);
  for(const name of ['0001_cloud_sync.sql','0002_server_time.sql','0003_nested_folders.sql','0005_planner_sync.sql']) await db.exec(sql(name));
  await db.exec(sql('0006_public_beta.sql'));
  await db.exec(sql('0007_beta_support.sql'));
  await db.exec(sql('0008_support_lifecycle.sql'));
  await db.exec(sql('0009_terms_acceptance.sql'));
  await db.exec(sql('0010_account_privacy_preferences.sql'));
  await db.exec(sql('0011_account_data_export.sql'));
  await db.exec(sql('0012_written_answer_erasure.sql'));
},60000);
afterAll(async()=>{await db?.close();});
async function as<T>(role:string,fn:()=>Promise<T>,uid=A){
  await db.exec(`set role ${role};select set_config('request.jwt.claim.sub','${uid}',false)`);
  try{return await fn();}finally{await db.exec('reset role');}
}
describe('beta database security',()=>{
  for(const table of ['cards','decks','folders','reviews','memories','misconceptions','planner_records']){
    it('keeps synthetic '+table+' records private to their owner',async()=>{
      await as('authenticated',()=>db.exec(`insert into public.${table}(id,updated_at,data) values('privacy-fixture',100,'{}')`),A);
      expect((await as('authenticated',()=>db.query(`select id from public.${table} where id='privacy-fixture'`),A)).rows).toHaveLength(1);
      expect((await as('authenticated',()=>db.query(`select id from public.${table} where id='privacy-fixture'`),B)).rows).toHaveLength(0);
      await expect(as('anon',()=>db.query(`select id from public.${table}`))).rejects.toThrow();
    });
  }
  it('prevents clients modifying quota tables or calling privileged RPC',async()=>{
    await expect(as('authenticated',()=>db.query('select * from public.retain_request_quota'))).rejects.toThrow();
    await expect(as('authenticated',()=>db.query(`select public.retain_consume_quota('${A}',2,10,20)`))).rejects.toThrow();
  });
  it('enforces a shared global limit across accounts',async()=>{
    const consume=(id:string)=>as('service_role',()=>db.query<{allowed:boolean}>(`select public.retain_consume_quota('${id}',2,3,2) as allowed`));
    expect((await consume(A)).rows[0].allowed).toBe(true);
    expect((await consume(B)).rows[0].allowed).toBe(true);
    expect((await consume(A)).rows[0].allowed).toBe(false);
  });
  it('isolates feedback and blocks forged ownership',async()=>{
    await as('authenticated',()=>db.exec("insert into public.retain_support(kind,message) values('feedback','test')"));
    expect((await as('authenticated',()=>db.query('select * from public.retain_support'),B)).rows).toHaveLength(0);
    await expect(as('authenticated',()=>db.exec(`insert into public.retain_support(user_id,kind,message) values('${B}','deletion','test')`))).rejects.toThrow();
  });
});

describe('privacy request lifecycle',()=>{
  it('accepts separate rights and complaint requests and stamps receipts on the server',async()=>{
    await as('authenticated',()=>db.exec("insert into public.retain_support(kind,message) values('privacy_rights','synthetic rights request'),('privacy_complaint','synthetic complaint')"),B);
    const rows=(await as('authenticated',()=>db.query<{status:string;acknowledged_at:string|null}>("select status,acknowledged_at from public.retain_support where kind in ('privacy_rights','privacy_complaint')"),B)).rows;
    expect(rows).toHaveLength(2);expect(rows.every(x=>x.status==='received'&&x.acknowledged_at===null)).toBe(true);
    expect((await as('authenticated',()=>db.query("select kind from public.retain_support where kind='privacy_complaint'"),A)).rows).toHaveLength(0);
  });
  it('does not allow learners to set or alter operator-only status',async()=>{
    await expect(as('authenticated',()=>db.exec("insert into public.retain_support(kind,message,status) values('deletion','synthetic','closed')"),B)).rejects.toThrow();
    await expect(as('authenticated',()=>db.exec("update public.retain_support set status='closed'"),B)).rejects.toThrow();
    await expect(as('authenticated',()=>db.exec("delete from public.retain_support"),B)).rejects.toThrow();
  });
  it('rejects invalid lifecycle timestamps and supports an operator acknowledgment',async()=>{
    await expect(db.exec("update public.retain_support set status='closed' where kind='privacy_complaint'")).rejects.toThrow();
    await db.exec("update public.retain_support set status='acknowledged',acknowledged_at=now() where kind='privacy_complaint'");
    expect((await as('authenticated',()=>db.query<{status:string}>("select status from public.retain_support where kind='privacy_complaint'"),B)).rows[0].status).toBe('acknowledged');
  });
});

describe('versioned service terms evidence',()=>{
  it('does not seed or activate unapproved terms',async()=>{
    expect((await as('anon',()=>db.query('select version from public.retain_terms_versions'))).rows).toHaveLength(0);
    await expect(as('authenticated',()=>db.exec("insert into public.retain_terms_versions(version,body,active) values('unauthorised','synthetic',true)"))).rejects.toThrow();
  });
  it('records an active version only once per authenticated account and hides other accounts',async()=>{
    await db.exec("insert into public.retain_terms_versions(version,body,active) values('test-v1','Synthetic test terms',true),('test-retired','Retired test terms',false)");
    await as('authenticated',()=>db.exec("insert into public.retain_terms_acceptances(version) values('test-v1') on conflict do nothing"),A);
    await as('authenticated',()=>db.exec("insert into public.retain_terms_acceptances(version) values('test-v1') on conflict do nothing"),A);
    expect((await as('authenticated',()=>db.query('select version,accepted_at from public.retain_terms_acceptances'),A)).rows).toHaveLength(1);
    expect((await as('authenticated',()=>db.query('select version from public.retain_terms_acceptances'),B)).rows).toHaveLength(0);
    await expect(as('anon',()=>db.query('select * from public.retain_terms_acceptances'))).rejects.toThrow();
  });
  it('prevents learners forging acceptance ownership, timestamp, old versions or editing receipts',async()=>{
    await expect(as('authenticated',()=>db.exec(`insert into public.retain_terms_acceptances(user_id,version) values('${A}','test-v1')`),B)).rejects.toThrow();
    await expect(as('authenticated',()=>db.exec("insert into public.retain_terms_acceptances(version,accepted_at) values('test-v1','2000-01-01')"),B)).rejects.toThrow();
    await expect(as('authenticated',()=>db.exec("insert into public.retain_terms_acceptances(version) values('test-retired')"),B)).rejects.toThrow();
    await expect(as('authenticated',()=>db.exec("update public.retain_terms_acceptances set accepted_at=now()"),A)).rejects.toThrow();
    await expect(as('authenticated',()=>db.exec("delete from public.retain_terms_acceptances"),A)).rejects.toThrow();
  });
  it('preserves historical terms and requires a distinct receipt for a new active version',async()=>{
    await expect(db.exec("update public.retain_terms_versions set body='changed' where version='test-v1'")).rejects.toThrow();
    await db.exec("update public.retain_terms_versions set active=false where version='test-v1';insert into public.retain_terms_versions(version,body,active) values('test-v2','Synthetic second version',true)");
    expect((await as('authenticated',()=>db.query("select version from public.retain_terms_acceptances where version='test-v2'"),A)).rows).toHaveLength(0);
    await as('authenticated',()=>db.exec("insert into public.retain_terms_acceptances(version) values('test-v2')"),A);
    expect((await as('authenticated',()=>db.query('select version from public.retain_terms_acceptances'),A)).rows).toHaveLength(2);
  });
});

describe('account-wide independent privacy preferences',()=>{
  it('starts with no opt-in, isolates account choices and allows independent withdrawal',async()=>{
    expect((await as('authenticated',()=>db.query('select * from public.retain_privacy_preferences'),A)).rows).toHaveLength(0);
    await as('authenticated',()=>db.exec("select public.retain_set_privacy_choice('written_answers','on');select public.retain_set_privacy_choice('recall_checks','rare')"),A);
    expect((await as('authenticated',()=>db.query('select * from public.retain_privacy_preferences'),B)).rows).toHaveLength(0);
    await as('authenticated',()=>db.exec("select public.retain_set_privacy_choice('written_answers','off')"),A);
    expect((await as('authenticated',()=>db.query("select purpose,choice from public.retain_privacy_preferences order by purpose"),A)).rows).toEqual([{purpose:'recall_checks',choice:'rare'},{purpose:'written_answers',choice:'off'}]);
  });
  it('denies anonymous access, direct forged writes and invalid choices',async()=>{
    await expect(as('anon',()=>db.query('select * from public.retain_privacy_preferences'))).rejects.toThrow();
    await expect(as('anon',()=>db.exec("select public.retain_set_privacy_choice('written_answers','on')"))).rejects.toThrow();
    await expect(as('authenticated',()=>db.exec("select public.retain_set_privacy_choice('written_answers','adaptive')"),B)).rejects.toThrow();
    await expect(as('authenticated',()=>db.exec("update public.retain_privacy_preferences set choice='on'"),B)).rejects.toThrow();
    await expect(as('authenticated',()=>db.exec("insert into public.retain_privacy_preferences(user_id,purpose,choice) values('${A}','learning_patterns','on')"),B)).rejects.toThrow();
  });
});

describe('study record write isolation and erasure in a disposable database',()=>{
  for(const table of ['cards','decks','folders','reviews','memories','misconceptions','planner_records']){
    it('prevents another learner changing or removing '+table+' rows',async()=>{
      await as('authenticated',()=>db.exec(`update public.${table} set data='{"test":"changed"}',updated_at=101 where id='privacy-fixture'`),B);
      await as('authenticated',()=>db.exec(`delete from public.${table} where id='privacy-fixture'`),B);
      const rows=(await as('authenticated',()=>db.query(`select data from public.${table} where id='privacy-fixture'`),A)).rows;
      expect(rows).toEqual([{data:{}}]);
      await expect(as('authenticated',()=>db.exec(`insert into public.${table}(user_id,id,updated_at,data) values('${A}','synthetic-forged-owner',100,'{}')`),B)).rejects.toThrow();
    });
  }
  it('cascades a disposable auth-account deletion to all study data, support and terms receipts',async()=>{
    const C='cccccccc-0000-0000-0000-000000000003';
    await db.exec(`insert into auth.users values ('${C}')`);
    const tables=['cards','decks','folders','reviews','memories','misconceptions','planner_records'];
    for(const table of tables)await as('authenticated',()=>db.exec(`insert into public.${table}(id,updated_at,data) values('erasure-fixture',100,'{}')`),C);
    await as('authenticated',()=>db.exec("insert into public.retain_support(kind,message) values('deletion','synthetic test')"),C);
    await as('authenticated',()=>db.exec("insert into public.retain_terms_acceptances(version) values('test-v2')"),C);
    await as('authenticated',()=>db.exec("select public.retain_set_privacy_choice('written_answers','on')"),C);
    await db.exec(`delete from auth.users where id='${C}'`);
    for(const table of [...tables,'retain_support','retain_terms_acceptances','retain_privacy_preferences']){
      expect((await db.query(`select user_id from public.${table} where user_id='${C}'`)).rows).toHaveLength(0);
    }
    expect((await db.query(`select id from public.cards where user_id='${A}' and id='privacy-fixture'`)).rows).toHaveLength(1);
    const check=readFileSync(resolve(__dirname,'../supabase/checks/verify_account_erasure.sql'),'utf8');
    const proof=await db.query<{category:string;remaining:number|string}>(check);
    expect(proof.rows).toHaveLength(11);
    expect(proof.rows.every(row=>Number(row.remaining)===0)).toBe(true);
  });
});

 describe('account cloud export',()=>{
  it('returns all ten categories and only the current account, including support and preferences',async()=>{
    const result=(await as('authenticated',()=>db.query<{data:any}>('select public.retain_export_my_data() as data'),A)).rows[0].data;
    expect(result.owner).toBe(A);
    expect(Object.keys(result.records)).toHaveLength(10);
    expect(result.records.cards.length).toBeGreaterThan(0);
    expect(result.records.retain_support.length).toBeGreaterThan(0);
    expect(result.records.retain_privacy_preferences.length).toBeGreaterThan(0);
    for(const rows of Object.values(result.records) as any[][])expect(rows.every(row=>row.user_id===A)).toBe(true);
    const other=(await as('authenticated',()=>db.query<{data:any}>('select public.retain_export_my_data() as data'),B)).rows[0].data;
    expect(other.owner).toBe(B);
    expect(other.records.cards).toHaveLength(0);
    await expect(as('anon',()=>db.query('select public.retain_export_my_data()'))).rejects.toThrow();
  });
});

describe('historical written answer erasure',()=>{
  it('erases only the caller, retains rating and prevents stale sync resurrection',async()=>{
    for(const uid of [A,B]){
      await as('authenticated',()=>db.exec("select public.retain_set_privacy_choice('written_answers','on')"),uid);
      await as('authenticated',()=>db.exec(`insert into public.reviews(id,updated_at,data) values('answer-fixture',100,'{"typedAnswer":"synthetic","rating":3}')`),uid);
    }
    const erased=await as('authenticated',()=>db.query<{n:number|string}>("select public.retain_erase_written_answers() as n"),A);
    expect(Number(erased.rows[0].n)).toBe(1);
    const read=(uid:string)=>as('authenticated',()=>db.query<{data:any}>("select data from public.reviews where id='answer-fixture'"),uid);
    expect((await read(A)).rows[0].data).toEqual({rating:3,writtenAnswerErased:true});
    expect((await read(B)).rows[0].data.typedAnswer).toBe('synthetic');
    await as('authenticated',()=>db.exec("select public.retain_set_privacy_choice('written_answers','on')"),A);
    await as('authenticated',()=>db.exec(`update public.reviews set data='{"typedAnswer":"stale","rating":3}' where id='answer-fixture'`),A);
    expect((await read(A)).rows[0].data.typedAnswer).toBeUndefined();
    await as('authenticated',()=>db.exec(`insert into public.reviews(id,updated_at,data) values('offline-old',200,'{"typedAnswer":"stale","rating":2}')`),A);
    expect((await as('authenticated',()=>db.query<{data:any}>("select data from public.reviews where id='offline-old'"),A)).rows[0].data).toEqual({rating:2,writtenAnswerErased:true});
    await expect(as('anon',()=>db.query('select public.retain_erase_written_answers()'))).rejects.toThrow();
  });
});
