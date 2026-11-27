import { useState, useRef, useEffect, useCallback } from 'react';
import { Shield, Plane, Instagram, Twitter, Linkedin, Mail, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CONTACT_EMAIL } from '../../lib/contact';

const LOGO_URL = '/images/fly-stable-logo.webp';

const NAV_SECTIONS = [
  {
    title: 'Knowledge Channels',
    ariaLabel: 'Knowledge channels',
    links: [
      { to: '/study', label: 'Library' },
      { to: '/practice', label: 'MCQ Practice' },
      { to: '/exams', label: 'Mock Simulator' }
    ]
  },
  {
    title: 'Logistical Command',
    ariaLabel: 'Logistical command',
    links: [
      { to: '/plans', label: 'Plans & Pricing' },
      { to: '/rentals', label: 'Rental Fleet' },
      { to: '/experts', label: 'Elite Mentorship' },
      { to: '/privacy', label: 'Privacy Protocol' },
      { to: '/security', label: 'Security Protocol' }
    ]
  }
];

const SOCIAL_LINKS = [
  { href: 'https://twitter.com/flystable', label: 'Follow Fly Stable on X / Twitter', Icon: Twitter },
  { href: 'https://instagram.com/flystable', label: 'Follow Fly Stable on Instagram', Icon: Instagram },
  { href: 'https://linkedin.com/company/flystable', label: 'Connect with Fly Stable on LinkedIn', Icon: Linkedin }
];

/* ---------- Fallback brand mark (pure SVG icons, always available) ---------- */

const BrandMark = () => (
  <div className="flex items-center gap-4" role="img" aria-label="Fly Stable Flight Intelligence">
    <div className="relative">
      <Shield className="w-10 h-10 text-white fill-white/10 stroke-[1.5px]" />
      <div className="absolute inset-0 flex items-center justify-center">
        <Plane className="w-5 h-5 text-fly-blue -rotate-12 translate-y-[-1px]" />
      </div>
    </div>
    <div className="flex flex-col">
      <span className="text-xl font-display font-black text-white tracking-tighter leading-none italic uppercase">
        Fly Stable
      </span>
      <span className="text-[8px] font-bold text-fly-gold/80 tracking-[0.4em] mt-1 uppercase">
        Flight Intelligence
      </span>
    </div>
  </div>
);

/* ---------- Logo with graceful fallback ---------- */

const Logo = () => {
  const [failed, setFailed] = useState(false);

  return (
    // Fixed slot prevents layout shift when the fallback swaps in.
    <div className="flex items-center shrink-0 h-[85px]">
      {!failed ? (
        <img
          src={LOGO_URL}
          alt="Fly Stable logo"
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-full w-auto object-contain"
          onError={() => setFailed(true)}
        />
      ) : (
        <BrandMark />
      )}
    </div>
  );
};

/* ---------- Footer ---------- */

export default function Footer() {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clean up the "copied" feedback timer on unmount.
  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopyEmail = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked (permissions / insecure context) → open mail client.
      window.location.href = `mailto:${CONTACT_EMAIL}`;
    }
  }, []);

  return (
    <footer className="bg-slate-900 border-t border-fly-gold/10 lg:min-h-[500px] flex flex-col justify-center py-12 pb-[calc(3rem+var(--sab))] text-slate-300 relative overflow-hidden">
      {/* Decorative watermark */}
      <div className="absolute top-0 right-0 p-24 opacity-[0.02] pointer-events-none select-none" aria-hidden="true">
        <Shield className="w-96 h-96 text-white" />
      </div>

      <div className="max-w-7xl mx-auto px-6 lg:px-12 relative z-10 w-full">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-12 lg:gap-16">
          {/* Brand */}
          <div className="col-span-1">
            <div className="flex items-center gap-4 mb-6">
              <Logo />
            </div>
            <p className="text-sm leading-relaxed text-slate-400 font-medium italic">
              Empowering the next generation of aviators with premium intelligence, operational
              gear, and expert mentorship.
            </p>
          </div>

          {/* Data-driven nav columns */}
          {NAV_SECTIONS.map((section) => (
            <nav key={section.title} aria-label={section.ariaLabel}>
              <h4 className="text-white font-display font-black mb-8 text-[11px] uppercase tracking-[0.3em] italic">
                {section.title}
              </h4>
              <ul className="space-y-4 text-[10px] font-black uppercase tracking-widest text-slate-400">
                {section.links.map((link) => (
                  <li key={link.to}>
                    <Link
                      to={link.to}
                      className="hover:text-fly-gold transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fly-gold/70"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}

          {/* Social + contact */}
          <div>
            <h4 className="text-white font-display font-black mb-8 text-[11px] uppercase tracking-[0.3em] italic">
              Signal Links
            </h4>
            <div className="flex gap-6 mb-10">
              {SOCIAL_LINKS.map(({ href, label, Icon }) => (
                <a
                  key={href}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  title={label}
                  className="text-slate-400 hover:text-fly-gold transition-all hover:-translate-y-0.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fly-gold/70"
                >
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </a>
              ))}
            </div>

            <div className="flex items-center gap-4 bg-slate-800/40 p-5 rounded-2xl border border-white/5">
              <Mail className="w-4 h-4 text-fly-gold shrink-0" aria-hidden="true" />
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="text-[10px] font-black tracking-widest uppercase hover:text-fly-gold transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fly-gold/70"
              >
                {CONTACT_EMAIL}
              </a>
              <button
                type="button"
                onClick={handleCopyEmail}
                aria-label={copied ? 'Email address copied' : 'Copy email address'}
                className="ml-auto text-slate-400 hover:text-fly-gold transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fly-gold/70"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Mail className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p
              role="status"
              aria-live="polite"
              className={`mt-2 text-[9px] font-black uppercase tracking-widest text-emerald-400 transition-opacity ${
                copied ? 'opacity-100' : 'opacity-0'
              }`}
            >
              Copied to clipboard
            </p>
          </div>
        </div>

        <div className="mt-16 pt-8 border-t border-white/5 text-center">
          <p className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-500">
            © {new Date().getFullYear()} Fly Stable Aviation Platform. All Rights Reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
