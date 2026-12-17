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
  return {id:user.id,email,password,token:session.access_token,refresh:session.refresh_token};
}
async function recoveryDrill(){
  const fixture=await account();
  const next='Reset-'+randomUUID()+'-9!';
  await call('/auth/v1/recover',{method:'POST',body:{email:fixture.email}});
  // Mailpit is loopback-only, part of this disposable CLI stack. Never read or log real mail or OTPs.
  let message;
  for(let attempt=0;attempt<20&&!message;attempt++){
    const res=await fetch('http://127.0.0.1:54324/api/v1/messages',{redirect:'error',signal:AbortSignal.timeout(5000)});
    assert.ok(res.ok,'Local mail capture available');
    const body=await res.json();
    message=body.messages?.find(m=>m.Subject==='Retain disposable recovery test'&&m.To?.some(t=>t.Address===fixture.email));
    if(!message)await new Promise(r=>setTimeout(r,500));
  }
  assert.ok(message?.ID,'Synthetic recovery message received');
  const detail=await fetch('http://127.0.0.1:54324/api/v1/message/'+encodeURIComponent(message.ID),{redirect:'error',signal:AbortSignal.timeout(5000)});
  assert.ok(detail.ok);
  const content=await detail.json();
  const otp=(String(content.HTML??'')+' '+String(content.Text??'')).match(/Retain recovery code:\\s*(\\d{6,10})/)?.[1];
  assert.ok(otp,'Recovery code is present');
  const recovery=await call('/auth/v1/verify',{method:'POST',body:{email:fixture.email,token:otp,type:'recovery'}});
  assert.equal(recovery.user.id,fixture.id);
  await call('/auth/v1/user',{method:'PUT',token:recovery.access_token,body:{password:next}});
  await call('/auth/v1/logout?scope=global',{method:'POST',token:recovery.access_token});
  async function denied(path,body){
    const res=await fetch(base+path,{method:'POST',headers:{apikey:anon,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});
    assert.ok(res.status>=400&&res.status<500,'Expected denial of '+path);
  }
  await denied('/auth/v1/verify',{email:fixture.email,token:otp,type:'recovery'});
  await denied('/auth/v1/token?grant_type=password',{email:fixture.email,password:fixture.password});
  const fresh=await call('/auth/v1/token?grant_type=password',{method:'POST',body:{email:fixture.email,password:next}});
  assert.equal(fresh.user.id,fixture.id);
  await denied('/auth/v1/token?grant_type=refresh_token',{refresh_token:fixture.refresh});
  await call('/auth/v1/logout?scope=global',{method:'POST',token:fresh.access_token});
  console.log('Disposable local recovery: email code, account binding, reset, one-time use and session revocation passed.');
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
  await recoveryDrill();
}finally{
  for(const id of created)await call('/auth/v1/admin/users/'+id,{method:'DELETE',key:admin}).catch(()=>{console.error('Local fixture cleanup failed; reset the disposable stack.');});
}
