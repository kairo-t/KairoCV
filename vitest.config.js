import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The Playground modules attach to `window`; jsdom gives us a DOM-ish global.
    environment: 'jsdom',
    include: ['tests/js/**/*.test.js'],
  },
});
