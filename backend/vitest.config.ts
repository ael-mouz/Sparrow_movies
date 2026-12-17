import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'node', env: { NODE_ENV: 'test', SESSION_SECRET: 'test-secret-test-secret-test-secret' }, fileParallelism: false },
});
