'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {PUBLIC_MODE} from '@/lib/public-mode';

/** Keep location feedback in the existing navigation instead of adding a secondary bar. */
export function StudyNavLinks(){
  const path=usePathname();
  const links=[{href:'/',label:'Dashboard'},...(PUBLIC_MODE?[{href:'/catalog',label:'Library'}]:[]),{href:'/plan',label:'Plan'},{href:'/memory',label:'Notes'}];
  return <>{links.map(({href,label})=>{
    const exact=path===href;
    const active=exact||(href!=='/'&&path.startsWith(href+'/'));
    return <Link key={href} href={href} className={'small study-nav-link'+(active?' active':'')} aria-current={exact?'page':undefined}>{label}</Link>;
  })}</>;
}
