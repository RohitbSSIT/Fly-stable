// jsdom lacks a few browser APIs the UI relies on (motion's whileInView, chart sizing, scroll restoration).
// Minimal stand-ins keep component tests close to real-browser behaviour.
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

// Unmount rendered components between tests (automatic only when Vitest globals are on).
afterEach(() => cleanup());

class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

if (typeof window !== 'undefined') {
  if (!('IntersectionObserver' in window)) {
    Object.defineProperty(window, 'IntersectionObserver', { writable: true, value: NoopObserver });
    Object.defineProperty(globalThis, 'IntersectionObserver', { writable: true, value: NoopObserver });
  }
  if (!('ResizeObserver' in window)) {
    Object.defineProperty(window, 'ResizeObserver', { writable: true, value: NoopObserver });
    Object.defineProperty(globalThis, 'ResizeObserver', { writable: true, value: NoopObserver });
  }
  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false
      })
    });
  }
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
}
