// Run against a disposable local Supabase stack ONLY. No real cloud credentials.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const base=process.env.RETAIN_LOCAL_API_URL||'http://127.0.0.1:54321';
const u=new URL(base);
if(u.origin!=='http://127.0.0.1:54321'||u.pathname!=='/'||u.username||u.password)throw Error('Only the disposable default loopback Supabase stack is supported.');
const anon=process.env.RETAIN_LOCAL_ANON_KEY;
const admin=process.env.RETAIN_LOCAL_SERVICE_ROLE_KEY;
if(!anon||!admin)throw Error('Supply only local CLI keys via environment variables.');
async function call(path,{method='GET',token,key=anon,body,expectStatus}={}){
  const res=await fetch(base+path,{method,redirect:'error',headers:{apikey:key,Authorization:'Bearer '+(token||key),'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  if(expectStatus!==undefined)assert.equal(res.status,expectStatus,path);
  else if(!res.ok){const failure=await res.json().catch(()=>null);const code=String(failure?.error_code??failure?.code??'');throw Error(path+' HTTP '+res.status+(/^[a-z0-9_]{1,50}$/i.test(code)?' '+code:''));}
  return res.status===204?null:await res.json().catch(()=>null);
}
const created=[];
async function account(){
  const email='fixture-'+randomUUID()+'@example.com',password='Test-'+randomUUID()+'-9!';
  const user=await call('/auth/v1/admin/users',{method:'POST',key:admin,body:{email,password,email_confirm:true}});
  assert.ok(user.id);created.push(user.id);
  const session=await call('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});
  assert.equal(session.user.id,user.id);
  return {id:user.id,token:session.access_token,refresh:session.refresh_token};
}
const study=['folders','decks','cards','reviews','misconceptions','memories','planner_records'];
try{
  const a=await account(),b=await account();
  const token=a.token;
  for(const table of study){
    await call('/rest/v1/'+table,{method:'POST',token,body:{id:'fixture',updated_at:100,data:{rating:3}}});
    assert.equal((await call('/rest/v1/'+table+'?id=eq.fixture',{token:b.token})).length,0,table);
    assert.equal((await call('/rest/v1/'+table+'?id=eq.fixture',{token})).length,1,table);
  }
  await call('/rest/v1/rpc/retain_set_privacy_choice',{method:'POST',token,body:{p_purpose:'written_answers',p_choice:'on'}});
  await call('/rest/v1/reviews',{method:'POST',token,body:{id:'response',updated_at:100,data:{rating:3,typedAnswer:'synthetic'}}});
  await call('/rest/v1/retain_support',{method:'POST',token,body:{kind:'privacy_rights',message:'synthetic'}});
  const before=await call('/rest/v1/rpc/retain_export_my_data',{method:'POST',token,body:{}});
  assert.equal(before.owner,a.id);assert.equal(Object.keys(before.records).length,10);
  assert.ok(before.records.reviews.some(r=>r.data.typedAnswer==='synthetic'));
  const erased=await call('/rest/v1/rpc/retain_erase_written_answers',{method:'POST',token,body:{}});
  assert.equal(erased,1);
  const after=await call('/rest/v1/rpc/retain_export_my_data',{method:'POST',token,body:{}});
  assert.ok(after.records.reviews.some(r=>r.id==='response'&&r.data.rating===3&&r.data.writtenAnswerErased===true&&!('typedAnswer' in r.data)));
  const other=await call('/rest/v1/rpc/retain_export_my_data',{method:'POST',token:b.token,body:{}});
  assert.equal(other.records.reviews.length,0);
  // Revoke the disposable account's refresh session before provider-admin deletion.
  await call('/auth/v1/logout?scope=global',{method:'POST',token});
  const revoked=await fetch(base+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:anon,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:a.refresh})});
  assert.ok(!revoked.ok,'Revoked refresh must fail');
  await call('/auth/v1/admin/users/'+a.id,{method:'DELETE',key:admin});
  created.splice(created.indexOf(a.id),1);
  for(const table of [...study,'retain_support','retain_terms_acceptances','retain_privacy_preferences']){
    assert.equal((await call('/rest/v1/'+table+'?user_id=eq.'+a.id,{key:admin})).length,0,table);
  }
  console.log('Disposable local Supabase: real auth, isolation, export, redaction, refresh revocation and account cascade passed.');
}finally{
  for(const id of created)await call('/auth/v1/admin/users/'+id,{method:'DELETE',key:admin}).catch(()=>{console.error('Local fixture cleanup failed; reset the disposable stack.');});
}
