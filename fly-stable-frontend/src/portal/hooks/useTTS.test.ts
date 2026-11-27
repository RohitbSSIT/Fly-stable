import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTTS } from './useTTS';

// ==========================================
// 🛡️ HIGH-FIDELITY WEB SPEECH API MOCK
// ==========================================

interface MockSpeechSynthesisVoice {
  name: string;
  lang: string;
  default: boolean;
  localService: boolean;
  voiceURI: string;
}

interface MockUtterance {
  text: string;
  voice: MockSpeechSynthesisVoice | null;
  rate: number;
  pitch: number;
  volume: number;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onstart: (() => void) | null;
}

interface MockSpeechSynthesis {
  paused: boolean;
  pending: boolean;
  speaking: boolean;
  getVoices: ReturnType<typeof vi.fn>;
  speak: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  resume: ReturnType<typeof vi.fn>;
  onvoiceschanged: (() => void) | null;
}

const createMockVoices = (): MockSpeechSynthesisVoice[] => [
  { name: 'Google US English', lang: 'en-US', default: true, localService: true, voiceURI: 'google-us' },
  { name: 'Microsoft Zira', lang: 'en-US', default: false, localService: true, voiceURI: 'ms-zira' },
  { name: 'Daniel (Natural)', lang: 'en-GB', default: false, localService: true, voiceURI: 'daniel-gb' }
];

class MockSpeechSynthesisUtterance implements MockUtterance {
  text: string;
  voice: MockSpeechSynthesisVoice | null = null;
  rate = 1;
  pitch = 1;
  volume = 1;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onstart: (() => void) | null = null;

  constructor(text: string) {
    this.text = text;
  }
}

const createMockSpeechSynthesis = (): MockSpeechSynthesis => ({
  paused: false,
  pending: false,
  speaking: false,
  getVoices: vi.fn(() => createMockVoices()),
  speak: vi.fn((utterance: MockUtterance) => {
    // Simulate async speech completion so Vitest fake timers can control it
    setTimeout(() => {
      if (utterance.onend) {
        utterance.onend();
      }
    }, 10);
  }),
  cancel: vi.fn(() => {
    // no-op: tests manipulate speaking state directly when required
  }),
  pause: vi.fn(() => {
    // no-op
  }),
  resume: vi.fn(() => {
    // no-op
  }),
  onvoiceschanged: null
});

/* ─────────────────────────────────────────────────────────────────────────── */

describe('useTTS Custom State Hook Suite', () => {
  let mockSynthesis: MockSpeechSynthesis;

  beforeEach(() => {
    mockSynthesis = createMockSpeechSynthesis();

    vi.stubGlobal('window', {
      speechSynthesis: mockSynthesis,
      SpeechSynthesisUtterance: MockSpeechSynthesisUtterance
    });
    vi.stubGlobal('SpeechSynthesisUtterance', MockSpeechSynthesisUtterance);

    localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    // Clean up any DOM artifacts injected by highlight tests
    document.querySelectorAll('.tts-active-highlight').forEach((el) => el.remove());
  });

  const dummySegments = [
    'Paris Peace Conference was held in 1919.',
    'Chicago Convention contains ninety-six articles.',
    'India has ratified the transit agreements.'
  ];

  it('TTS-1: successfully initializes default states and priorities', () => {
    const { result } = renderHook(() => useTTS(dummySegments, 'chapter-test-id'));

    expect(result.current.isPlaying).toBe(false);
    expect(result.current.isPaused).toBe(false);
    expect(result.current.currentIdx).toBe(0);
    expect(result.current.playbackSpeed).toBe(1);
    expect(result.current.autoHighlightEnabled).toBe(true);
    expect(result.current.autoFollowEnabled).toBe(true);
  });

  it('TTS-2: dynamically calculates listen duration based on word count', () => {
    const { result } = renderHook(() => useTTS(dummySegments, 'chapter-test-id'));

    // Total words: approx 18. Divided by WPM 160 = under 1 minute → rounds to 1
    expect(result.current.estimatedMinutes).toBe(1);
  });

  it('TTS-3: persistent speed modifications are saved in localStorage', () => {
    const { result } = renderHook(() => useTTS(dummySegments, 'chapter-test-id'));

    act(() => {
      result.current.setSpeed(1.5);
    });

    expect(result.current.playbackSpeed).toBe(1.5);
    expect(localStorage.getItem('study_hub_tts_speed')).toBe('1.5');
  });

  it('TTS-4: persistent visual highlight settings are saved in localStorage', () => {
    const { result } = renderHook(() => useTTS(dummySegments, 'chapter-test-id'));

    act(() => {
      result.current.setAutoHighlightEnabled(false);
    });

    expect(result.current.autoHighlightEnabled).toBe(false);
    expect(localStorage.getItem('study_hub_tts_highlight')).toBe('false');
  });

  it('TTS-5: dynamic snippet-hash saves positions and successfully recovers progress on reload', () => {
    vi.useFakeTimers();
    const cacheKey = 'study_hub_tts_resume_chapter-test-id';

    // Simulate prior session cache by injecting snippet of paragraph 2
    localStorage.setItem(
      cacheKey,
      JSON.stringify({
        index: 1,
        snippet: 'Chicago Convention contains ninety-six',
        timestamp: Date.now()
      })
    );

    const { result } = renderHook(() =>
      useTTS(dummySegments, 'chapter-test-id', { autoResumeEnabled: true })
    );

    expect(result.current.hasActiveSession).toBe(true);

    let recovered = false;
    act(() => {
      recovered = result.current.loadResumePosition();
    });
    expect(recovered).toBe(true);

    // Advance past the hook's internal speak trigger timeout (20 ms)
    act(() => {
      vi.advanceTimersByTime(25);
    });

    // Cursor must immediately target paragraph index 1
    expect(result.current.currentIdx).toBe(1);
    expect(result.current.isPlaying).toBe(true);
    expect(mockSynthesis.speak).toHaveBeenCalledTimes(1);
  });

  it('TTS-6: auto-progression advances sequentially when paragraph triggers end event', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useTTS(dummySegments, 'chapter-test-id'));

    act(() => {
      result.current.play(0);
    });

    expect(result.current.currentIdx).toBe(0);
    expect(result.current.isPlaying).toBe(true);

    // Advance past the hook's decoupled speak timeout (20 ms) + mock utterance onend (10 ms)
    act(() => {
      vi.advanceTimersByTime(50);
    });

    // Must automatically advance to index 1
    expect(result.current.currentIdx).toBe(1);
  });

  it('TTS-7: granular skips next/prev alter indexes correctly', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useTTS(dummySegments, 'chapter-test-id'));

    act(() => {
      result.current.play(0);
    });

    expect(result.current.currentIdx).toBe(0);

    act(() => {
      vi.advanceTimersByTime(200);
      result.current.next();
    });
    expect(result.current.currentIdx).toBe(1);

    act(() => {
      vi.advanceTimersByTime(200);
      result.current.prev();
    });
    expect(result.current.currentIdx).toBe(0);
  });

  it('TTS-8: unmounting the hook triggers immediate SpeechSynthesis cancel and clears watchdog', () => {
    vi.useFakeTimers();
    const { result, unmount } = renderHook(() => useTTS(dummySegments, 'chapter-test-id'));

    act(() => {
      result.current.play(0);
    });

    // Advance past the decoupled speak timeout so utterance is queued
    act(() => {
      vi.advanceTimersByTime(50);
    });

    expect(mockSynthesis.speak).toHaveBeenCalled();

    unmount();
    expect(mockSynthesis.cancel).toHaveBeenCalled();
  });

  it('TTS-9: rapid spam control test prevents concurrent triggers', () => {
    vi.useFakeTimers();

    const originalSpeak = mockSynthesis.speak;
    const deadlockSpeak = vi.fn<(utterance: MockUtterance) => void>(() => {
      mockSynthesis.speaking = true;
      // Intentionally never call onend to simulate deadlock
    });

    mockSynthesis.speak = deadlockSpeak;

    try {
      const { result } = renderHook(() => useTTS(dummySegments, 'chapter-test-id'));

      act(() => {
        for (let i = 0; i < 10; i++) {
          result.current.play(0);
        }
      });

      // Advance past any internal decoupled timeouts
      act(() => {
        vi.advanceTimersByTime(100);
      });

      // Speak should only be invoked once due to debounce / concurrency locks
      expect(mockSynthesis.speak).toHaveBeenCalledTimes(1);
    } finally {
      mockSynthesis.speak = originalSpeak;
    }
  });

  it('TTS-10: watchdog deadlock trigger advances index correctly', () => {
    vi.useFakeTimers();

    const originalSpeak = mockSynthesis.speak;
    const deadlockSpeak = vi.fn<(utterance: MockUtterance) => void>(() => {
      mockSynthesis.speaking = true;
      // Intentionally never call onend to force watchdog rescue
    });

    mockSynthesis.speak = deadlockSpeak;

    try {
      const { result } = renderHook(() => useTTS(dummySegments, 'chapter-test-id'));

      act(() => {
        result.current.play(0);
      });

      expect(result.current.currentIdx).toBe(0);

      // Fast-forward time past the watchdog safety timeout bound (~8000 ms)
      act(() => {
        vi.advanceTimersByTime(12000);
      });

      expect(result.current.currentIdx).toBe(1);
    } finally {
      mockSynthesis.speak = originalSpeak;
    }
  });

  it('TTS-11: clearAllHighlights cleans up classes on stopped state', () => {
    const dummyElement = document.createElement('div');
    dummyElement.className = 'tts-active-highlight';
    document.body.appendChild(dummyElement);

    expect(document.querySelectorAll('.tts-active-highlight')).toHaveLength(1);

    try {
      const { result } = renderHook(() => useTTS(dummySegments, 'chapter-test-id'));

      act(() => {
        result.current.stop();
      });

      expect(document.querySelectorAll('.tts-active-highlight')).toHaveLength(0);
    } finally {
      if (document.body.contains(dummyElement)) {
        document.body.removeChild(dummyElement);
      }
    }
  });

  it('TTS-12: duplicate onvoiceschanged registrations handle voices list updates smoothly', () => {
    const { result } = renderHook(() => useTTS(dummySegments, 'chapter-test-id'));

    act(() => {
      if (mockSynthesis.onvoiceschanged) {
        mockSynthesis.onvoiceschanged();
        mockSynthesis.onvoiceschanged();
      }
    });

    expect(result.current.voices.length).toBe(3);
  });

  it('TTS-13: corrupted JSON in localStorage recovers gracefully', () => {
    const cacheKey = 'study_hub_tts_resume_chapter-test-id';
    localStorage.setItem(cacheKey, '{invalid-json');

    // Suppress expected parsing noise from test output
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { result } = renderHook(() => useTTS(dummySegments, 'chapter-test-id'));

    let recovered = false;
    act(() => {
      recovered = result.current.loadResumePosition();
    });

    expect(recovered).toBe(false);
    expect(result.current.currentIdx).toBe(0);

    consoleSpy.mockRestore();
  });

  it('TTS-14: voice loading hydration retry successfully loads voices after initial empty return', () => {
    vi.useFakeTimers();

    let getVoicesCallCount = 0;
    const originalGetVoices = mockSynthesis.getVoices;

    const flakyGetVoices = vi.fn(() => {
      getVoicesCallCount++;
      return getVoicesCallCount === 1 ? [] : createMockVoices();
    });

    mockSynthesis.getVoices = flakyGetVoices;

    try {
      const { result } = renderHook(() => useTTS(dummySegments, 'chapter-test-id'));

      // Voices list should initially be empty
      expect(result.current.voices.length).toBe(0);

      // Fast-forward past the retry timer (~250 ms)
      act(() => {
        vi.advanceTimersByTime(300);
      });

      // Voices list should be populated now
      expect(result.current.voices.length).toBe(3);
    } finally {
      mockSynthesis.getVoices = originalGetVoices;
    }
  });

  it('TTS-15: loadResumePosition with autoResumeEnabled = false recovers index but does not trigger autoplay', () => {
    const cacheKey = 'study_hub_tts_resume_chapter-test-id';
    localStorage.setItem(
      cacheKey,
      JSON.stringify({
        index: 1,
        snippet: 'Chicago Convention contains ninety-six',
        timestamp: Date.now()
      })
    );

    const { result } = renderHook(() =>
      useTTS(dummySegments, 'chapter-test-id', { autoResumeEnabled: false })
    );
    expect(result.current.hasActiveSession).toBe(true);

    act(() => {
      result.current.loadResumePosition();
    });

    // Index is restored but no speak() should fire and isPlaying is false
    expect(result.current.currentIdx).toBe(1);
    expect(result.current.isPlaying).toBe(false);
  });
});