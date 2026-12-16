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
