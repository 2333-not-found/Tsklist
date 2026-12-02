import '@testing-library/jest-dom/vitest';

if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: /min-width:\s*900px/.test(query),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

const globalWindow = window as unknown as Record<string, unknown>;
if (!globalWindow.ResizeObserver) {
  globalWindow.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
