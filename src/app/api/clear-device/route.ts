import {NextRequest} from 'next/server';
export const dynamic='force-dynamic';

// No account/cloud writes. A same-origin POST is required; GET cannot clear data.
export function POST(request:NextRequest){
  const headers={'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'};
  // Next's internal URL can use a different hostname behind a reverse proxy.
  // Require the browser's same-origin fetch metadata plus its Origin/Host match.
  let sameOrigin=false;
  try{
    const origin=new URL(request.headers.get('origin')??'');
    sameOrigin=(origin.protocol==='https:'||origin.protocol==='http:')&&
      origin.origin===request.headers.get('origin')&&origin.host===request.headers.get('host')&&
      request.headers.get('sec-fetch-site')==='same-origin';
  }catch{/* reject missing or malformed origin */}
  if(process.env.NEXT_PUBLIC_RETAIN_PUBLIC!=='1'||!sameOrigin){
    return new Response('Device clearing is unavailable for this request.',{status:403,headers});
  }
  return new Response('Local clearing requested.',{headers:{...headers,'Clear-Site-Data':'"storage"'}});
}
