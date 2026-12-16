import {NextRequest,NextResponse} from 'next/server';
import {strictCsp} from './lib/security/csp';
export function middleware(request:NextRequest){
  if(process.env.NEXT_PUBLIC_RETAIN_PUBLIC!=='1'||process.env.RETAIN_STRICT_CSP!=='1')return NextResponse.next();
  const nonce=crypto.randomUUID();
  const policy=strictCsp(nonce,process.env.NEXT_PUBLIC_SUPABASE_URL??'');
  const headers=new Headers(request.headers);
  headers.set('x-retain-nonce',nonce);
  headers.set('Content-Security-Policy',policy);
  const response=NextResponse.next({request:{headers}});
  response.headers.set('Content-Security-Policy',policy);
  response.headers.set('Cache-Control','private, no-store, max-age=0');
  return response;
}
export const config={matcher:['/((?!_next/static|_next/image|favicon.ico).*)']};
