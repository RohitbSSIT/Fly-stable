/**
 * Plays an premium, organic "felt-mallet" tactile click sound
 * synthesized dynamically using physical modeling on the Web Audio API. 
 * Styled after luxury hardware and highly-engineered products for a satisfying, non-annoying touch feedback.
 */
export const playHapticFeedback = () => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
    
    const now = ctx.currentTime;
    
    // Low, soothing physical resonance point (240Hz: deeply calming, warm pitch)
    const baseFreq = 240; 
    
    // 1. Solid core wood/glass block (felt-tipped strike)
    const oscCore = ctx.createOscillator();
    const gainCore = ctx.createGain();
    oscCore.type = 'sine';
    oscCore.frequency.setValueAtTime(baseFreq, now);
    
    // Super fast but rounded envelope - 4ms linear fade in to avoid digital pops
    gainCore.gain.setValueAtTime(0, now);
    gainCore.gain.linearRampToValueAtTime(0.08, now + 0.004); 
    gainCore.gain.exponentialRampToValueAtTime(0.001, now + 0.08); // Decays in 80ms
    
    oscCore.connect(gainCore);
    gainCore.connect(ctx.destination);
    
    // 2. Sympathetic overtone (adds physical material depth - 1.6x frequency ratio)
    const oscOvertone = ctx.createOscillator();
    const gainOvertone = ctx.createGain();
    oscOvertone.type = 'sine';
    oscOvertone.frequency.setValueAtTime(baseFreq * 1.618, now); // Golden ratio overtone
    
    gainOvertone.gain.setValueAtTime(0, now);
    gainOvertone.gain.linearRampToValueAtTime(0.02, now + 0.004);
    gainOvertone.gain.exponentialRampToValueAtTime(0.001, now + 0.05); // Decays faster for a tight, high-end feel
    
    oscOvertone.connect(gainOvertone);
    gainOvertone.connect(ctx.destination);

    // 3. Low-frequency acoustic pillow (gives standard speakers a gorgeous organic bass presence)
    const oscPillow = ctx.createOscillator();
    const gainPillow = ctx.createGain();
    oscPillow.type = 'sine';
    oscPillow.frequency.setValueAtTime(120, now); // Low physical body
    
    gainPillow.gain.setValueAtTime(0, now);
    gainPillow.gain.linearRampToValueAtTime(0.06, now + 0.005);
    gainPillow.gain.exponentialRampToValueAtTime(0.001, now + 0.12); // Warm gentle sub decay

    // Restrict high frequencies with a smooth lowpass filter
    const lpFilter = ctx.createBiquadFilter();
    lpFilter.type = 'lowpass';
    lpFilter.frequency.setValueAtTime(160, now); // Keeps the sub completely woolly & luxurious
    
    oscPillow.connect(lpFilter);
    lpFilter.connect(gainPillow);
    gainPillow.connect(ctx.destination);
    
    // Synchronous trigger
    oscCore.start(now);
    oscOvertone.start(now);
    oscPillow.start(now);
    
    // Self-disposal safety
    oscCore.stop(now + 0.1);
    oscOvertone.stop(now + 0.08);
    oscPillow.stop(now + 0.15);
    
    setTimeout(() => {
      try {
        ctx.close();
      } catch {
        /* audio context cleanup failure is safely ignored */
      }
    }, 250);
  } catch {
    // Fail silently to safeguard robust page lifecycle
  }
};
