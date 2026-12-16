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
  await db.exec(sql('0006_public_beta.sql'));
  await db.exec(sql('0007_beta_support.sql'));
},60000);
afterAll(async()=>{await db?.close();});
async function as<T>(role:string,fn:()=>Promise<T>,uid=A){
  await db.exec(`set role ${role};select set_config('request.jwt.claim.sub','${uid}',false)`);
  try{return await fn();}finally{await db.exec('reset role');}
}
describe('beta database security',()=>{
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
