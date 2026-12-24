'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { apiKeep, apiRecent, forgetAll, stored } from '@/lib/client';
import CompanySetup from './CompanySetup';
import PasswordForm from './PasswordForm';

const Icon = ({ d }: { d: string }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);

// The company's own name and logo, loaded once and kept for the rest of the visit.
type Company = { name: string; logo: string; email?: string; phone?: string; address?: string };
let company: Company | null = null;
type Me = { hosted: boolean; user: { email: string; name: string; role?: string; mustChange?: boolean } | null };
let meKept: Me | null = null;
let asked = false; // both are loaded again once per visit
let setupNeeded = false; // a new login that has not given its company details yet
// The company's details for a screen: what is known now, and again whenever it changes.
export function useCompany(): Company | null {
  const [co, setCo] = useState<Company | null>(company);
  useEffect(() => { const sync = () => setCo(company); sync(); window.addEventListener('company-changed', sync); return () => window.removeEventListener('company-changed', sync); }, []);
  return co;
}
export function setCompany(c: Company) { company = c; if (typeof window !== 'undefined') window.dispatchEvent(new Event('company-changed')); }

export const useLogin = () => { const [u, setU] = useState(meKept?.user || null); useEffect(() => { apiRecent<Me>('/api/auth/me').then((m) => setU(m.user)).catch(() => {}); }, []); return u; };

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [me, setMe] = useState<Me | null>(meKept);
  const co = useCompany();
  const [setup, setSetup] = useState(setupNeeded);
  const [newPass, setNewPass] = useState(false); // still has the password they were given
  useEffect(() => {
    // what the last visit showed appears at once; the fresh answer replaces it when it arrives
    if (!company) { const c = stored('/api/settings')?.settings?.company; if (c) setCompany(c); }
    if (!meKept) { const m = stored<Me>('/api/auth/me'); if (m?.user || m?.hosted === false) { meKept = m; setMe(m); } }
    if (!asked) {
      asked = true;
      const who = apiKeep<Me>('/api/auth/me').then((m) => { meKept = m; setMe(m); setNewPass(!!m.user?.mustChange); }).catch(() => {});
      apiKeep('/api/settings').then(async (d) => {
        if (d?.settings?.company) setCompany(d.settings.company);
        if (d?.settings?.needsSetup) { await who; setupNeeded = true; setSetup(true); } // the sign-in name and email are offered as a start
      }).catch(() => {});
    }
  }, []);
  const signOut = async () => { await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {}); forgetAll(); window.location.href = '/login'; };
  const on = (p: string) => (p === '/' ? path === '/' : path.startsWith(p));
  return (
    <div className="shell">
      <aside className="side">
        <Link href="/" className="brand">{co?.logo ? <img className="brand-logo" src={co.logo} alt={co.name} /> : <><span className="brand-mark" /><span>SunCraft<small>3D</small></span></>}</Link>
        <nav className="nav">
          <Link href="/" className={on('/') ? 'on' : ''}><Icon d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z" />Dashboard</Link>
          <Link href="/projects" className={on('/projects') || on('/designs') ? 'on' : ''}><Icon d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />Projects</Link>
          <Link href="/settings" className={on('/settings') ? 'on' : ''}><Icon d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.8-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.8H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.8-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.8h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />Settings</Link>
          <a href="/guide" target="_blank" rel="noopener"><Icon d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.2a2.6 2.6 0 0 1 5 .8c0 1.8-2.5 2.2-2.5 4M12 17.2v.1" /><span><span className="wide-only">User </span>guide</span></a>
        </nav>
        <div className="side-foot"><span className="wide-only">{co?.logo ? 'SunCraft3D · ' : ''}Solar plant layout planner<br /></span>
          {me?.hosted
            ? <><span className="wide-only">{me.user ? <span style={{ wordBreak: 'break-all' }}>{me.user.name || me.user.email}{me.user.role === 'admin' ? ' · Admin' : ''}</span> : null}<br /></span><a href="#" onClick={(e) => { e.preventDefault(); signOut(); }}>Sign out</a></>
            : <span className="wide-only">Data is saved on this computer.</span>}
        </div>
      </aside>
      <main className="main">{children}</main>
      {newPass && <PasswordForm first login={me?.user?.email} onDone={() => { forgetAll(); window.location.href = '/'; }} />}
      {setup && !newPass && <CompanySetup suggested={{ name: me?.user?.name || '', email: me?.user?.email?.includes('@') ? me.user.email : '' }} onDone={(s) => { setupNeeded = false; setSetup(false); if (s?.company) setCompany(s.company); }} />}
    </div>
  );
}
