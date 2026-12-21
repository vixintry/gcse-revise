/** Separate, in-memory password recovery. Never loads the study database or writes a Retain session. */
export const RECOVERY_ENABLED=process.env.NEXT_PUBLIC_RETAIN_PUBLIC==='1'&&process.env.NEXT_PUBLIC_RETAIN_RECOVERY==='1';
export const RECOVERY_NOTICE='If an eligible account exists and email delivery is available, a recovery code will be sent. Check your inbox and spam folder.';
export function validNewPassword(value:string){return value.length>=12&&value.length<=128&&new TextEncoder().encode(value).length<=72;}
export function createRecovery(config:{url:string;anonKey:string;fetcher?:typeof fetch}){
  const base=new URL(config.url);
  if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw new Error('Recovery is not configured.');
  const emailOf=(email:string)=>email.trim().toLowerCase();
  const validEmail=(email:string)=>email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const request=(path:string,method:string,body?:unknown,token?:string)=>(config.fetcher??fetch)(base.origin+'/auth/v1/'+path,{
    method,cache:'no-store',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',
    headers:{apikey:config.anonKey,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000),
  });
  return {
    async send(email:string){
      const address=emailOf(email);
      if(!validEmail(address))throw new Error('Enter a valid email address.');
      // Same message for every provider outcome to avoid exposing account existence.
      try{await request('recover','POST',{email:address});}catch{/* no credentials or provider response logged */}
      return RECOVERY_NOTICE;
    },
    async reset(email:string,code:string,password:string):Promise<{revoked:boolean}>{
      const address=emailOf(email);
      if(!validEmail(address)||!/^\d{6,10}$/.test(code.trim())||!validNewPassword(password))throw new Error('Check your email, recovery code and new password.');
      let token:string|undefined;
      let changed=false;
      let revoked=false;
      try{
        const verified=await request('verify','POST',{email:address,token:code.trim(),type:'recovery'});
        if(!verified.ok)throw new Error();
        const data=await verified.json();
        if(typeof data?.access_token!=='string'||!data.access_token)throw new Error();
        token=data.access_token;
        if(typeof data.user?.email!=='string'||emailOf(data.user.email)!==address)throw new Error();
        const result=await request('user','PUT',{password},token);
        if(!result.ok)throw new Error();
        changed=true;
      }catch{throw new Error('Could not reset the password. Request a new code or contact account support.');}
      finally{
        // The temporary session must never become the app session, even on failure.
        if(token){
          try{
            const result=await request('logout?scope='+(changed?'global':'local'),'POST',undefined,token);
            revoked=result.ok;
          }catch{/* expiry and provider revocation are independent */}
        }
      }
      return {revoked};
    }
  };
}
