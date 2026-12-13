import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  resolve: { conditions: ['@repo-digest/source'] },
  test: {
    include: ['test/**/*.spec.ts'],
    environment: 'node',
  },
});
