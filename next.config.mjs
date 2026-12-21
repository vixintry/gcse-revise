/** @type {import('next').NextConfig} */
if (process.env.VERCEL === '1' && process.env.NEXT_PUBLIC_RETAIN_PUBLIC !== '1') {
  throw new Error('Hosted Retain requires NEXT_PUBLIC_RETAIN_PUBLIC=1. See docs/PUBLIC-BETA.md.');
}
// A conservative resource policy for protected hosted deployments. Next's inline
// bootstrap and existing style attributes still need inline support; strict
// nonce-based script enforcement remains a separate compatibility review.
function resourcePolicy(){
  const url=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL||'https://example.invalid');
  if(url.protocol!=='https:'||url.username||url.password)throw new Error('Hosted cloud URL must be HTTPS.');
  return "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' "+url.origin+"; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; frame-src 'none'; form-action 'self'; worker-src 'self' blob:; media-src 'self'; manifest-src 'self'";
}
const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{
      source: '/(.*)',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'same-origin' },
        ...(process.env.NEXT_PUBLIC_RETAIN_PUBLIC==='1'&&process.env.RETAIN_STRICT_CSP==='1'?[]:[{ key: 'Content-Security-Policy', value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'" }]),
        ...(process.env.NEXT_PUBLIC_RETAIN_PUBLIC==='1' && process.env.RETAIN_RESOURCE_CSP==='1' ? [{key:'Content-Security-Policy-Report-Only',value:resourcePolicy()}] : []),
        { key: 'X-DNS-Prefetch-Control', value: 'off' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ],
    }];
  },
};
export default nextConfig;
