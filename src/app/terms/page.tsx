import Link from 'next/link';
import {TERMS_ENABLED,parseTermsVersion} from '@/lib/terms';

export const dynamic='force-dynamic';
export default async function TermsPage(){
  let terms=null;
  if(TERMS_ENABLED){
    try{
      const url=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL??'');
      const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if(url.protocol==='https:'&&key){
        const response=await fetch(url.origin+'/rest/v1/retain_terms_versions?select=version,body,published_at&active=eq.true',{headers:{apikey:key},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
        if(response.ok)terms=parseTermsVersion(await response.json());
      }
    }catch{/* No unpublished draft or provider error is shown. */}
  }
  return <div className="stack"><h1>Service terms</h1>
    {terms?<section className="panel stack"><p>Version {terms.version}</p><div style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{terms.body}</div></section>:<p>Approved public service terms are not available. Retain is a closed test, not open for public registration.</p>}
    <p>Service terms and optional privacy choices are separate. <Link href="/privacy">Privacy information and contact</Link> · <Link href="/account">Account</Link></p></div>;
}
