import {NextResponse} from 'next/server';
export const dynamic='force-dynamic';
// Liveness only. No provider credentials, account data, configuration values or dependency claims.
export function GET(){
  return NextResponse.json({status:'ok'},{headers:{'Cache-Control':'no-store'}});
}
