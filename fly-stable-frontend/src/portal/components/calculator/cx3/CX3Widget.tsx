import React, { useState, useEffect } from 'react';
import { CX3FlightComputer } from './CX3FlightComputer';
import { Calculator, X, ChevronUp } from 'lucide-react';

interface CX3WidgetProps {
  isAirNavigation?: boolean;
  dockedByDefault?: boolean;
}

export const CX3Widget: React.FC<CX3WidgetProps> = ({
  dockedByDefault = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isDocked, setIsDocked] = useState(dockedByDefault);
  const [isMinimized, setIsMinimized] = useState(false);
  // How far the footer reaches into the viewport, so the launcher can sit just above it.
  const [footerLift, setFooterLift] = useState(0);

  // Global hotkey Alt+C to toggle calculator
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setIsOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  // Keep the launcher above the footer (rather than hiding it, which made it unreachable on short pages).
  useEffect(() => {
    const handleScroll = () => {
      const footer = document.querySelector('footer');
      const overlap = footer ? window.innerHeight - footer.getBoundingClientRect().top : 0;
      setFooterLift(Math.max(0, Math.round(overlap)));
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, []);

  return (
    <>
      {/* Floating Tactical Launcher Button — FlyStable Aviation Gold Theme */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => {
            setIsOpen(true);
            setIsMinimized(false);
          }}
          style={footerLift ? { bottom: footerLift + 16 } : undefined}
          className="fixed right-4 sm:right-6 bottom-4 sm:bottom-6 z-40 flex items-center gap-3.5 px-4 py-3 rounded-full bg-slate-950/90 backdrop-blur-xl text-white border border-fly-gold/40 hover:border-fly-gold shadow-2xl shadow-slate-950/40 hover:shadow-fly-gold/20 hover:-translate-y-0.5 active:scale-95 transition-all duration-300 group cursor-pointer"
          title="Open ASA CX-3 Flight Computer (Alt+C)"
          aria-label="Open ASA CX-3 Flight Computer (Alt+C)"
        >
          {/* Glowing brand icon container with gold gradient */}
          <div className="relative w-9 h-9 rounded-full bg-gradient-to-br from-fly-bronze to-fly-gold p-0.5 shadow-md shadow-fly-gold/25 group-hover:scale-105 transition-transform duration-300 shrink-0">
            <div className="w-full h-full rounded-full bg-slate-950/90 flex items-center justify-center text-fly-gold group-hover:bg-transparent group-hover:text-slate-950 transition-colors duration-300">
              <Calculator className="w-4 h-4 stroke-[2.2]" />
            </div>
            {/* Live active beacon */}
            <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-fly-gold opacity-75 motion-reduce:animate-none" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-fly-gold" />
            </span>
          </div>

          {/* Title & Tactical badge */}
          <div className="flex flex-col text-left">
            <div className="flex items-center gap-2">
              <span className="text-xs font-display font-black tracking-tight text-white group-hover:text-fly-gold transition-colors">
                Flight Computer
              </span>
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-fly-gold/20 text-fly-gold border border-fly-gold/40 tracking-wider font-mono">
                CX-3
              </span>
            </div>
            <span className="text-[10px] text-slate-400 group-hover:text-slate-300 font-medium transition-colors">
              Air Navigation Systems
            </span>
          </div>

          {/* Hotkey Badge */}
          <span className="ml-1 text-[9px] px-2 py-0.5 rounded-md bg-slate-900/90 text-slate-400 border border-slate-800 font-mono hidden sm:inline group-hover:border-fly-gold/40 group-hover:text-fly-gold transition-colors">
            Alt+C
          </span>
        </button>
      )}

      {/* When Minimized: Compact Pill */}
      {isOpen && isMinimized && (
        <div
          style={footerLift ? { bottom: footerLift + 16 } : undefined}
          className="fixed right-4 sm:right-6 bottom-4 sm:bottom-6 z-40 flex items-center gap-3 px-4 py-2.5 rounded-full bg-slate-950/90 border border-fly-gold/40 hover:border-fly-gold shadow-2xl shadow-slate-950/40 backdrop-blur-xl transition-all duration-300"
        >
          <div className="flex items-center gap-2.5 cursor-pointer" onClick={() => setIsMinimized(false)}>
            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-fly-bronze to-fly-gold p-0.5">
              <div className="w-full h-full rounded-full bg-slate-950 flex items-center justify-center text-fly-gold">
                <Calculator size={13} />
              </div>
            </div>
            <span className="text-xs font-display font-black text-white tracking-tight">Flight Computer</span>
            <span className="text-[9px] font-bold text-fly-gold font-mono tracking-wider bg-fly-gold/15 px-2 py-0.5 rounded-full border border-fly-gold/30">
              • ACTIVE
            </span>
          </div>
          <div className="flex items-center gap-1 ml-2 border-l border-slate-800 pl-2">
            <button
              type="button"
              onClick={() => setIsMinimized(false)}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Expand (Alt+C)"
              aria-label="Expand Flight Computer"
            >
              <ChevronUp size={14} />
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
              title="Close"
              aria-label="Close Flight Computer"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Active Calculator Modal / Dock Window */}
      {isOpen && !isMinimized && (
        <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-end sm:p-6 p-2">
          <div className="pointer-events-auto max-h-[96vh] overflow-y-auto rounded-2xl shadow-2xl transition-all">
            <CX3FlightComputer
              isDocked={isDocked}
              onToggleDock={() => setIsDocked(!isDocked)}
              onClose={() => setIsOpen(false)}
              onMinimize={() => setIsMinimized(true)}
              isMinimized={isMinimized}
            />
          </div>
        </div>
      )}
    </>
  );
};
