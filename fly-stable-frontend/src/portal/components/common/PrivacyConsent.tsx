import React, { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth/AuthContext';
import { ShieldCheck, Info } from 'lucide-react';
import { m, AnimatePresence } from 'motion/react';

const CONSENT_VERSION = '1.28';
const consentKey = (userId: string) => `fs_privacy_consent_${userId}_v${CONSENT_VERSION}`;

const readConsent = (userId: string): string | null => {
  try {
    return localStorage.getItem(consentKey(userId));
  } catch {
    return null;
  }
};

/**
 * Privacy Consent Overlay
 * Asks each signed-in user once (per notice version) to acknowledge how their
 * learning activity is recorded. The choice is kept in this browser.
 */
const PrivacyConsent: React.FC = () => {
  const { user } = useAuth();
  const [answeredFor, setAnsweredFor] = useState<string | null>(null);
  const pending = Boolean(user) && answeredFor !== user!.id && readConsent(user!.id) === null;

  useEffect(() => {
    if (!pending) return;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [pending]);

  if (!pending || !user) return null;

  const handleConsent = (status: 'accepted' | 'declined') => {
    try {
      localStorage.setItem(consentKey(user.id), JSON.stringify({ status, at: new Date().toISOString() }));
    } catch {
      // Storage unavailable: the choice applies to this visit only.
    }
    setAnsweredFor(user.id);
  };

  return (
    <AnimatePresence>
      <m.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/20 backdrop-blur-sm pointer-events-auto"
      >
        <m.div 
          initial={{ scale: 0.95, opacity: 0, y: 20 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.95, opacity: 0, y: 20 }}
          transition={{ type: 'spring', damping: 25, stiffness: 200 }}
          className="w-full max-w-md bg-white border border-slate-200 p-6 rounded-[2rem] relative overflow-hidden shadow-2xl"
        >
          <div className="absolute top-0 right-0 p-6 opacity-[0.03] pointer-events-none">
            <ShieldCheck className="w-40 h-40 text-slate-900" />
          </div>

          <div className="flex gap-4 mb-5">
            <div className="w-12 h-12 bg-fly-blue/10 rounded-2xl flex items-center justify-center shrink-0 border border-fly-blue/20">
              <ShieldCheck className="w-6 h-6 text-fly-blue" />
            </div>
            <div>
              <h3 className="text-slate-900 font-display font-black italic text-lg leading-tight uppercase tracking-tighter">Pilot Logs & Privacy</h3>
              <p className="text-slate-500 text-xs font-bold mt-1">Activity Synchronization Protocol</p>
            </div>
          </div>

          <p className="text-slate-600 text-[13px] leading-relaxed mb-6 font-medium">
            To track your training, Fly Stable records your exam attempts, practice answers and study progress. They are stored securely with your account.
          </p>

          <div className="flex items-center gap-3">
            <button
              id="acknowledge-consent-btn"
              onClick={() => handleConsent('accepted')}
              className="flex-grow bg-fly-blue text-white py-3 px-6 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-blue-600 transition-all active:scale-95 shadow-lg shadow-blue-500/20 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
            >
              <span>Acknowledge & Proceed</span>
            </button>
            <button
              onClick={() => handleConsent('declined')}
              title="Decline activity synchronization"
              className="bg-slate-50 text-slate-500 py-3 px-4 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-100 transition-all active:scale-95 border border-slate-200 disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center"
            >
              <Info className="w-4 h-4" />
            </button>
          </div>
          
          <div className="mt-4 pt-4 border-t border-slate-100 flex justify-between items-center">
            <a href="/privacy" className="text-[9px] text-slate-400 uppercase font-black tracking-widest hover:text-fly-blue transition-colors">Privacy Protocol</a>
            <span className="text-[9px] text-slate-400 font-mono uppercase">FS-V1.28</span>
          </div>
        </m.div>
      </m.div>
    </AnimatePresence>
  );
};

export default PrivacyConsent;
