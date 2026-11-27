import React from 'react';
import { m, AnimatePresence } from 'motion/react';
import { ShieldAlert, X } from 'lucide-react';

interface MissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  isSaving?: boolean;
}

export default function MissionModal({ isOpen, onClose, onConfirm, title, description, isSaving = false }: MissionModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={isSaving ? undefined : onClose}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-[100]"
          />
          <div className="fixed inset-0 flex items-center justify-center z-[101] p-4">
            <m.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="w-full max-w-lg bg-slate-900 border border-fly-gold/30 rounded-[2.5rem] p-8 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.8)]"
            >
              <div className="flex items-center gap-4 mb-6">
                <div className="w-12 h-12 bg-fly-gold/10 rounded-2xl flex items-center justify-center border border-fly-gold/20">
                  <ShieldAlert className="w-6 h-6 text-fly-gold" />
                </div>
                <h3 className="text-xl font-display font-black text-white tracking-tighter italic uppercase">{title}</h3>
                <button onClick={onClose} disabled={isSaving} className="ml-auto p-2 text-slate-500 hover:text-white transition-colors disabled:opacity-30">
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              <p className="text-slate-400 text-sm leading-relaxed mb-8">{description}</p>
              
              <div className="flex gap-4">
                <button
                  onClick={onClose}
                  disabled={isSaving}
                  className="flex-1 py-4 px-6 rounded-2xl bg-white/5 text-slate-300 font-bold uppercase tracking-widest text-[10px] hover:bg-white/10 transition-all border border-transparent hover:border-slate-700 disabled:opacity-30"
                >
                  Cancel
                </button>
                <button
                  onClick={onConfirm}
                  disabled={isSaving}
                  className="flex-1 py-4 px-6 rounded-2xl bg-fly-gold text-slate-900 font-black uppercase tracking-widest text-[10px] hover:bg-fly-bronze hover:text-white transition-all shadow-lg shadow-fly-gold/20 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isSaving ? (
                    <>
                      <svg className="animate-spin h-3.5 w-3.5 text-slate-900" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                      Transmitting...
                    </>
                  ) : "Confirm & Submit"}
                </button>
              </div>
            </m.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
}
