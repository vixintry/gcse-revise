import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import {headers} from 'next/headers';
import './globals.css';
import './design.css';
import { PublicGate } from '@/components/PublicGate';
import { PUBLIC_MODE } from '@/lib/public-mode';
import { ThemeToggle } from '@/components/ThemeToggle';
import { SyncBadge, SyncProvider } from '@/components/SyncProvider';

export const metadata: Metadata = { title: 'Retain: GCSE revision', description: 'Adaptive spaced-repetition flashcards for GCSE revision' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

const themeScript = `try{var t=localStorage.getItem('theme');if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce=PUBLIC_MODE&&process.env.RETAIN_STRICT_CSP==='1'?(await headers()).get('x-retain-nonce')??undefined:undefined;
  return (
    <html lang="en-GB" suppressHydrationWarning>
      <head><script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>
        <SyncProvider>
        <a className="skip-link" href="#main-content">Skip to main content</a>
        <header className="nav">
          <nav className="nav-in" aria-label="Main navigation">
            <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true"><i/><i/><i/></span>Retain</Link>
            <span className="row nav-links"><Link href="/" className="small">Dashboard</Link>{PUBLIC_MODE&&<Link href="/catalog" className="small">Library</Link>}<Link href="/plan" className="small">Plan</Link><Link href="/memory" className="small">Notes</Link><SyncBadge /><ThemeToggle /></span>
          </nav>
        </header>
        <main id="main-content" tabIndex={-1} className="wrap"><PublicGate>{children}</PublicGate></main>
        {PUBLIC_MODE&&<footer className="wrap small muted"><Link href="/privacy">Privacy and data</Link> · <Link href="/terms">Service terms</Link> · <Link href="/support">Feedback and account help</Link></footer>}
        </SyncProvider>
      </body>
    </html>
  );
}

