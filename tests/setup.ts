import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// jsdom doesn't ship matchMedia — stub it so components that use
// it (e.g. RideChoice's PWA detection, MapCanvas's orientation
// check) don't blow up in unit tests. Defaults to "no match" which
// is the right answer for both `(display-mode: standalone)` and
// `(orientation: portrait)` under jsdom.
if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

afterEach(() => {
  cleanup();
});
