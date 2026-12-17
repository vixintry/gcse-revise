/** Per-document nonce policy; inline CSS remains necessary for maths and style attributes. */
export function strictCsp(nonce:string,cloudUrl:string):string{
  if(!/^[a-f0-9-]{36}$/.test(nonce))throw new Error('Invalid CSP nonce.');
  const url=new URL(cloudUrl);
  if(url.protocol!=='https:'||url.username||url.password)throw new Error('Invalid hosted cloud origin.');
  return [
    "default-src 'self'",
    "script-src 'self' 'nonce-"+nonce+"' 'strict-dynamic'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' "+url.origin,
    "base-uri 'none'","object-src 'none'","frame-ancestors 'none'","frame-src 'none'",
    "form-action 'self'","worker-src 'self' blob:","media-src 'self'","manifest-src 'self'"
  ].join('; ');
}
