import {NextRequest} from 'next/server';
export const dynamic='force-dynamic';

// No account/cloud writes. A same-origin POST is required; GET cannot clear data.
export function POST(request:NextRequest){
  const headers={'Cache-Control':'no-store','Content-Type':'text/html; charset=utf-8'};
  if(process.env.NEXT_PUBLIC_RETAIN_PUBLIC!=='1'||request.headers.get('origin')!==request.nextUrl.origin||
    request.headers.get('sec-fetch-site')==='cross-site'){
    return new Response('Device clearing is unavailable for this request.',{status:403,headers});
  }
  return new Response(`<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Clear this device | Retain</title></head><body><main><h1>Local clearing requested</h1><p>Retain asked your browser to clear this site's storage. Not all browsers support this request. Close every Retain tab, check your browser's site-data settings, and manually remove any remaining Retain storage. Downloaded files are separate. Your cloud account was not deleted.</p><p><a href="/account">Return to sign-in</a></p></main></body></html>`,{
    headers:{...headers,'Clear-Site-Data':'"storage"','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}
  });
}
