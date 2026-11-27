import { useState, useEffect, useRef, useMemo, useCallback } from 'react';

export type TTSPlaybackState = 'idle' | 'loading' | 'playing' | 'paused' | 'stopped' | 'error';

export interface TTSState {
  isPlaying: boolean;
  isPaused: boolean;
  playbackState: TTSPlaybackState;
  currentIdx: number;
  playbackSpeed: number;
  selectedVoice: SpeechSynthesisVoice | null;
  voices: SpeechSynthesisVoice[];
  autoFollowEnabled: boolean;
  estimatedMinutes: number;
  hasActiveSession: boolean;
}

export interface TTSConfig {
  /**
   * If true, resume position triggers immediate playback.
   * If false, only sets the index without autoplay.
   * Defaults to false.
   */
  autoResumeEnabled?: boolean;
}

// ==================================================
// ⚙️ CO-LOCATED SYSTEM CONSTANTS
// ==================================================
const BASE_WORDS_PER_SECOND = 2.67; // ~160 WPM
const WATCHDOG_SAFETY_MULTIPLIER = 3.0; // Watchdog multiplier factor
const WATCHDOG_MIN_DURATION_MS = 8000; // Watchdog safety minimum duration
const CLICK_DEBOUNCE_MS = 150; // Click debounce controller delay
const VOICE_HYDRATE_RETRY_MS = 250; // Voice hydrator retry delay
const VOICE_HYDRATE_RETRY_MAX = 2; // Capped voice loading retries

// ==================================================
// 📡 CENTRALIZED ENTERPRISE DEBUG LOGGER
// ==================================================
const logTTS = (message: string, ...optionalParams: any[]) => {
  const isDev = typeof window !== 'undefined' && 
    ((window.location && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) || 
     process.env.NODE_ENV !== 'production');
  if (isDev) {
    console.log(`[TTS] ${message}`, ...optionalParams);
  }
};

/**
 * Custom hook to orchestrate Library Text-to-Speech (TTS) narration.
 * Uses a deterministic Finite State Machine (FSM) to prevent overlapping audio
 * and race conditions during tab navigation, chapter shifts, or mobile backgrounding.
 *
 * @param textSegments Ordered array of plain text paragraphs to read.
 * @param chapterId ID of the active study chapter for resume caching.
 * @param config Optional player customization options (e.g. autoResumeEnabled).
 */
export function useTTS(textSegments: string[], chapterId: string, config?: TTSConfig) {
  const autoResumeEnabled = config?.autoResumeEnabled ?? false;

  // FSM Centralized Playback state
  const [playbackState, setPlaybackState] = useState<TTSPlaybackState>('idle');
  const playbackStateRef = useRef<TTSPlaybackState>('idle');

  // Legacy state booleans maintained in sync for strict backward compatibility
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const isPlayingRef = useRef(false);
  const isPausedRef = useRef(false);

  const [currentIdx, setCurrentIdx] = useState(0);
  const currentIdxRef = useRef(0);
  
  // Persistent settings
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(() => {
    try {
      const stored = localStorage.getItem('study_hub_tts_speed');
      return stored ? parseFloat(stored) : 1;
    } catch {
      return 1;
    }
  });

  const [selectedVoiceName, setSelectedVoiceName] = useState<string | null>(() => {
    try {
      return localStorage.getItem('study_hub_tts_voice');
    } catch {
      return null;
    }
  });

  const [autoHighlightEnabled, setAutoHighlightEnabled] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('study_hub_tts_highlight');
      return stored !== 'false'; // Default to true
    } catch {
      return true;
    }
  });

  const [autoFollowEnabled, setAutoFollowEnabled] = useState(true);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [hasActiveSession, setHasActiveSession] = useState(false);

  // Synchronized refs for event callbacks and lifecycle management
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const activeUtteranceIdRef = useRef<number>(0);
  const watchdogTimerRef = useRef<NodeJS.Timeout | number | null>(null);
  const clickLockRef = useRef<boolean>(false);
  const recoveryAttemptsRef = useRef<number>(0);
  
  // Mobile silent unlock trigger control
  const mobileUnlockPlayedRef = useRef<boolean>(false);

  // Asynchronous unmount lifecycle barrier
  const unmountedRef = useRef<boolean>(false);
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  // Sync refs to prevent stale state issues in asynchronous SpeechSynthesis handlers
  useEffect(() => {
    currentIdxRef.current = currentIdx;
  }, [currentIdx]);

  // ==================================================
  // ⚡ Predictable FSM State Transitions
  // ==================================================
  const transitionTo = useCallback((nextState: TTSPlaybackState) => {
    if (unmountedRef.current) return;

    logTTS(`State Transition: ${playbackStateRef.current} -> ${nextState}`);
    setPlaybackState(nextState);
    playbackStateRef.current = nextState;

    // Synchronize legacy booleans and their refs immediately
    const nextPlaying = nextState === 'playing';
    const nextPaused = nextState === 'paused';

    setIsPlaying(nextPlaying);
    isPlayingRef.current = nextPlaying;

    setIsPaused(nextPaused);
    isPausedRef.current = nextPaused;

    // Perform highlight cleanup sweeps on stops and errors
    if (nextState === 'stopped' || nextState === 'error' || nextState === 'idle') {
      clearAllHighlights();
    }
  }, []);

  // Centralized click controller to prevent button double firing spam
  const debounceAction = (action: () => void) => {
    if (clickLockRef.current) {
      logTTS('Control action debounced to prevent concurrent SpeechSynthesis triggers.');
      return;
    }
    if (unmountedRef.current) return;

    clickLockRef.current = true;
    action();
    setTimeout(() => {
      if (!unmountedRef.current) {
        clickLockRef.current = false;
      }
    }, CLICK_DEBOUNCE_MS);
  };

  // High-performance DOM sweep to strip lingering segment highlights
  const clearAllHighlights = () => {
    if (typeof document === 'undefined') return;
    const highlightedElements = document.querySelectorAll('.tts-active-highlight');
    highlightedElements.forEach(el => {
      el.classList.remove('tts-active-highlight');
    });
  };

  // Dynamic Listen Time Calculation
  const totalWords = useMemo(() => {
    return textSegments.reduce((acc, segment) => {
      const words = segment.trim().split(/\s+/).filter(w => w.length > 0).length;
      return acc + words;
    }, 0);
  }, [textSegments]);

  const estimatedMinutes = useMemo(() => {
    if (totalWords === 0) return 0;
    const baseMinutes = totalWords / 160;
    return Math.max(1, Math.round(baseMinutes / playbackSpeed));
  }, [totalWords, playbackSpeed]);

  // Voice Selection priority resolution
  const selectedVoice = useMemo(() => {
    if (voices.length === 0) return null;
    if (selectedVoiceName) {
      const matched = voices.find(v => v.name === selectedVoiceName);
      if (matched) return matched;
    }
    
    const englishVoices = voices.filter(v => v.lang.startsWith('en'));
    if (englishVoices.length === 0) return voices[0] || null;

    const premiumMatch = englishVoices.find(v => 
      v.name.includes('Natural') || 
      v.name.includes('Google') || 
      v.name.includes('Samantha') || 
      v.name.includes('Daniel')
    );
    
    return premiumMatch || englishVoices[0] || voices[0];
  }, [voices, selectedVoiceName]);

  // ==================================================
  // 📡 Singleton Voice changed registration
  // ==================================================
  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;

    let retryCount = 0;
    const loadVoices = () => {
      if (unmountedRef.current) return;
      const allVoices = window.speechSynthesis.getVoices() || [];
      if (allVoices.length > 0) {
        logTTS(`Voices populated asynchronously: ${allVoices.length} voices loaded.`);
        setVoices(allVoices);
      } else if (retryCount < VOICE_HYDRATE_RETRY_MAX) {
        retryCount++;
        setTimeout(() => {
          if (!unmountedRef.current) {
            loadVoices();
          }
        }, VOICE_HYDRATE_RETRY_MS * retryCount);
      }
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;

    return () => {
      if (window.speechSynthesis) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, []);

  // Sync session check on load or chapter change
  useEffect(() => {
    if (!chapterId) return;
    const cacheKey = `study_hub_tts_resume_${chapterId}`;
    try {
      const stored = localStorage.getItem(cacheKey);
      if (!unmountedRef.current) {
        setHasActiveSession(!!stored);
      }
    } catch {
      if (!unmountedRef.current) {
        setHasActiveSession(false);
      }
    }
  }, [chapterId, textSegments]);

  // Helper Snippet Caching
  const getSnippet = (text: string) => text.slice(0, 35).trim();

  const saveResumePosition = (idx: number, text: string) => {
    if (!chapterId || !text || unmountedRef.current) return;
    const cacheKey = `study_hub_tts_resume_${chapterId}`;
    try {
      localStorage.setItem(cacheKey, JSON.stringify({
        index: idx,
        snippet: getSnippet(text),
        timestamp: Date.now()
      }));
      setHasActiveSession(true);
    } catch (e) {
      console.error('Failed to write TTS resume position cache:', e);
    }
  };

  const loadResumePosition = (): boolean => {
    if (!chapterId || textSegments.length === 0 || unmountedRef.current) return false;
    const cacheKey = `study_hub_tts_resume_${chapterId}`;
    try {
      const stored = localStorage.getItem(cacheKey);
      if (!stored) return false;

      const parsed = JSON.parse(stored);
      if (typeof parsed !== 'object' || parsed === null) return false;

      // Snippet matching scanner
      const matchedIdx = textSegments.findIndex(seg => getSnippet(seg) === parsed.snippet);
      if (matchedIdx !== -1) {
        logTTS(`Position recovered successfully via snippet match at index ${matchedIdx}`);
        setCurrentIdx(matchedIdx);
        if (autoResumeEnabled) {
          play(matchedIdx);
        }
        return true;
      }

      // Index boundary fallback validation
      if (typeof parsed.index === 'number' && parsed.index >= 0 && parsed.index < textSegments.length) {
        logTTS(`Position recovered via boundary-validated raw index ${parsed.index}`);
        setCurrentIdx(parsed.index);
        if (autoResumeEnabled) {
          play(parsed.index);
        }
        return true;
      }
    } catch (err) {
      console.error('Failed to restore TTS position:', err);
    }
    return false;
  };

  // ==================================================
  // ⚡ Watchdog Stalled Utterance recovery
  // ==================================================
  const startWatchdog = (text: string, utteranceId: number, index: number) => {
    clearWatchdog();

    const wordCount = text.trim().split(/\s+/).filter(w => w.length > 0).length;
    const expectedDurationMs = Math.max(
      WATCHDOG_MIN_DURATION_MS, 
      (wordCount / (playbackSpeed * BASE_WORDS_PER_SECOND)) * 1000 * WATCHDOG_SAFETY_MULTIPLIER
    );

    logTTS(`Utterance Watchdog enabled for ID ${utteranceId}. Stalled timeout bound at ${expectedDurationMs}ms.`);

    watchdogTimerRef.current = setTimeout(() => {
      if (unmountedRef.current) return;

      if (
        activeUtteranceIdRef.current === utteranceId &&
        playbackStateRef.current === 'playing'
      ) {
        logTTS(`[WATCHDOG TRIGGERED] Speech synthesis deadlock detected on Utterance ID ${utteranceId} at index ${index}. Recovering...`);
        
        if (window.speechSynthesis) {
          window.speechSynthesis.cancel();
        }
        activeUtteranceIdRef.current = 0; // invalidate obsolete triggers

        const nextIdx = index + 1;
        recoveryAttemptsRef.current = 0; // Reset watchdog recovery count
        if (nextIdx < textSegments.length) {
          speak(nextIdx);
        } else {
          transitionTo('stopped');
        }
      }
    }, expectedDurationMs);
  };

  const clearWatchdog = () => {
    if (watchdogTimerRef.current) {
      clearTimeout(watchdogTimerRef.current as NodeJS.Timeout);
      watchdogTimerRef.current = null;
    }
  };

  const isMobileDevice = () => {
    if (typeof navigator === 'undefined') return false;
    return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  };

  // ==================================================
  // ⚡ Centralized Speech Synthesis Controller
  // ==================================================
  const speak = (index: number) => {
    if (unmountedRef.current) return;

    if (typeof window === 'undefined' || !window.speechSynthesis) {
      logTTS('Safe Speak Guard active: SpeechSynthesis API not supported.');
      return;
    }

    // RECOMMENDED: SAFE SPEAK MOBILE FOCUS GUARD
    if (isMobileDevice() && !document.hasFocus()) {
      logTTS('[Safe Speak Guard] Suppressing speech execution: active document lacks focus on mobile.');
      return;
    }

    // Strictly cancel overlapping speech synthesis queues
    window.speechSynthesis.cancel();

    // Utterance concurrency lock key increment
    const utteranceId = activeUtteranceIdRef.current + 1;
    activeUtteranceIdRef.current = utteranceId;

    const text = textSegments[index];
    if (!text) {
      logTTS(`Index ${index} holds empty text. Halting playback.`);
      transitionTo('stopped');
      return;
    }

    logTTS(`Narration triggered for Utterance ID ${utteranceId} at index ${index}`);
    setCurrentIdx(index);
    saveResumePosition(index, text);

    // iOS silent-utterance unlock guard: exactly once per session
    if (isMobileDevice() && !mobileUnlockPlayedRef.current) {
      try {
        logTTS('Registering iOS user-gesture context trigger.');
        const silentUtterance = new SpeechSynthesisUtterance(' ');
        silentUtterance.volume = 0;
        window.speechSynthesis.speak(silentUtterance);
        mobileUnlockPlayedRef.current = true;
      } catch (err) {
        console.error('Silent utterance speech context unlock failure:', err);
      }
    }

    const utterance = new SpeechSynthesisUtterance(text);
    if (selectedVoice) {
      utterance.voice = selectedVoice;
    }
    utterance.rate = playbackSpeed;
    utterance.onend = () => {
      if (unmountedRef.current) return;

      // Invalidation check
      if (utteranceId !== activeUtteranceIdRef.current) {
        logTTS(`[onend] Obsolete Utterance ID ${utteranceId} ignored. Current active key is ${activeUtteranceIdRef.current}`);
        return;
      }
      clearWatchdog();

      // P0 RESET: Reset recovery attempts ref on success
      recoveryAttemptsRef.current = 0;

      if (playbackStateRef.current === 'playing') {
        const nextIdx = index + 1;
        if (nextIdx < textSegments.length) {
          speak(nextIdx);
        } else {
          transitionTo('stopped');
        }
      }
    };

    utterance.onerror = (event) => {
      if (unmountedRef.current) return;

      // Invalidation check
      if (utteranceId !== activeUtteranceIdRef.current) {
        logTTS(`[onerror] Obsolete Utterance ID ${utteranceId} error event ignored.`);
        return;
      }
      clearWatchdog();

      logTTS(`Utterance ID ${utteranceId} reported error trigger: ${event.error}`);

      if (event.error === 'canceled' || playbackStateRef.current === 'paused' || playbackStateRef.current === 'stopped') {
        logTTS(`Ignoring ${event.error} error as it is an intentional user cancellation.`);
        return;
      }

      // RECOMMENDATION: EXPONENTIAL BACKOFF FOR INTERRUPTION RECOVERIES
      if (event.error === 'interrupted' && playbackStateRef.current === 'playing') {
        const attempts = recoveryAttemptsRef.current;
        if (attempts < 3) {
          recoveryAttemptsRef.current = attempts + 1;
          const backoffDelay = 250 * Math.pow(2, attempts); // 250ms -> 500ms -> 1000ms
          logTTS(`Interrupted speech recovery retry ${attempts + 1}/3. Rescheduling in ${backoffDelay}ms...`);
          
          setTimeout(() => {
            if (unmountedRef.current) return;
            if (
              playbackStateRef.current === 'playing' &&
              utteranceId === activeUtteranceIdRef.current
            ) {
              speak(index);
            }
          }, backoffDelay);
        } else {
          logTTS('Interrupted speech recovery limits exceeded. Transitioning to error state.');
          recoveryAttemptsRef.current = 0; // Reset attempts on failure transition
          transitionTo('error');
        }
      } else {
        // Any non-interruption error transitions directly to FSM error state
        recoveryAttemptsRef.current = 0; // Reset attempts on other failures
        transitionTo('error');
      }
    };

    // P0: Tiny 20ms timeout to allow Chrome audio thread to process cancel() and let React update DOM classes instantly
    setTimeout(() => {
      if (unmountedRef.current) return;
      if (utteranceId !== activeUtteranceIdRef.current) {
        logTTS(`[speak] Obsolete Utterance ID ${utteranceId} caught inside delay thread. Ignoring.`);
        return;
      }

      // Activate the stalled speech watchdog
      startWatchdog(text, utteranceId, index);

      activeUtteranceRef.current = utterance;
      window.speechSynthesis.speak(utterance);
    }, 20);
  };

  // ==================================================
  // ⚡ User Operational Controls (Debounced)
  // ==================================================
  const play = (index?: number) => {
    debounceAction(() => {
      const targetIdx = index !== undefined ? index : currentIdx;
      recoveryAttemptsRef.current = 0;
      transitionTo('playing');
      speak(targetIdx);
    });
  };

  const pause = useCallback(() => {
    debounceAction(() => {
      if (typeof window === 'undefined' || !window.speechSynthesis) return;
      
      logTTS('Explicit Pause triggered. Simulating pause via cancellation.');
      clearWatchdog();
      transitionTo('paused');
      window.speechSynthesis.cancel();
    });
  }, [transitionTo]);

  const resume = () => {
    debounceAction(() => {
      if (typeof window === 'undefined' || !window.speechSynthesis) return;
      
      logTTS('Explicit Resume triggered. Re-triggering speak for index', currentIdx);
      recoveryAttemptsRef.current = 0;
      transitionTo('playing');
      speak(currentIdx);
    });
  };

  const stop = () => {
    debounceAction(() => {
      if (typeof window === 'undefined' || !window.speechSynthesis) return;
      
      logTTS('Explicit Stop triggered. Resetting speech session.');
      clearWatchdog();
      activeUtteranceIdRef.current = 0; // invalidate all asynchronous loops
      transitionTo('stopped');
      window.speechSynthesis.cancel();
    });
  };

  const next = () => {
    debounceAction(() => {
      const nextIdx = currentIdx + 1;
      recoveryAttemptsRef.current = 0;
      if (nextIdx < textSegments.length) {
        speak(nextIdx);
      } else {
        transitionTo('stopped');
      }
    });
  };

  const prev = () => {
    debounceAction(() => {
      const prevIdx = currentIdx - 1;
      recoveryAttemptsRef.current = 0;
      if (prevIdx >= 0) {
        speak(prevIdx);
      } else {
        speak(0);
      }
    });
  };

  const setSpeed = (speed: number) => {
    setPlaybackSpeed(speed);
    try {
      localStorage.setItem('study_hub_tts_speed', String(speed));
    } catch {
      /* ignore storage error */
    }
    
    if (playbackStateRef.current === 'playing') {
      speak(currentIdx);
    }
  };

  const setVoice = (voice: SpeechSynthesisVoice | null) => {
    if (!voice) return;
    setSelectedVoiceName(voice.name);
    try {
      localStorage.setItem('study_hub_tts_voice', voice.name);
    } catch {
      /* ignore storage error */
    }
    
    if (playbackStateRef.current === 'playing') {
      speak(currentIdx);
    }
  };

  const updateAutoHighlight = (enabled: boolean) => {
    setAutoHighlightEnabled(enabled);
    try {
      localStorage.setItem('study_hub_tts_highlight', String(enabled));
    } catch {
      /* ignore storage error */
    }
    if (!enabled) {
      clearAllHighlights();
    }
  };

  // Sync ref with pause logic for Tab switcher triggers
  const pauseRef = useRef(pause);
  useEffect(() => {
    pauseRef.current = pause;
  }, [pause]);

  // Secure cleanup on route change / chapter transition
  useEffect(() => {
    logTTS(`Chapter transition caught. Resetting SpeechSynthesis engine. New Chapter: ${chapterId}`);
    clearWatchdog();
    activeUtteranceIdRef.current = 0;
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    transitionTo('idle');
  }, [chapterId, transitionTo]);

  // Tab switch / visibility background auto-pause
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleVisibilityChange = () => {
      if (document.hidden && playbackStateRef.current === 'playing') {
        logTTS('Tab backgrounded. Automatically pausing active speech.');
        pauseRef.current();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Airtight unmount hook cleanup
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      logTTS('Hook unmounting. Sanitizing all timeouts and speech synthesis contexts.');
      clearWatchdog();
      activeUtteranceIdRef.current = 0;
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  return {
    isPlaying,
    isPaused,
    playbackState,
    currentIdx,
    playbackSpeed,
    selectedVoice,
    voices,
    autoFollowEnabled,
    setAutoFollowEnabled,
    autoHighlightEnabled,
    setAutoHighlightEnabled: updateAutoHighlight,
    estimatedMinutes,
    hasActiveSession,
    play,
    pause,
    resume,
    stop,
    next,
    prev,
    setSpeed,
    setVoice,
    loadResumePosition
  };
}
