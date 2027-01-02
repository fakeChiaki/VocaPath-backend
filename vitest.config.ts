import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';
import { TEST_DATABASE_URL } from './test/support/env.js';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      // Ámbito: los módulos de todos los casos de uso.
      include: [
        'src/app.setup.ts',
        'src/app.controller.ts',
        'src/auth/**/*.ts',
        'src/users/**/*.ts',
        'src/scores/**/*.ts',
        'src/paes-tests/**/*.ts',
        'src/careers/**/*.ts',
        'src/favorites/**/*.ts',
        'src/simulator/**/*.ts',
        'src/vocational-tests/**/*.ts',
        'src/paes-dates/**/*.ts',
        'src/universities/**/*.ts',
        'src/scraper/**/*.ts',
      ],
      // Sin lógica propia: declaraciones de módulos, DTO (validan con decoradores), tipos y glue de Nest/Passport.
      exclude: [
        'src/**/*.spec.ts',
        'src/**/*.module.ts',
        'src/**/dto/**',
        'src/**/types/**',
        'src/auth/decorators/**',
        'src/auth/guards/local-auth.guard.ts',
        // Entrada CLI de `pnpm run scrape`: solo arranca Nest y llama a ScraperRunner.
        'src/scraper/run.ts',
      ],
      thresholds: { lines: 70, branches: 70, functions: 70, statements: 70 },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.spec.ts', 'test/support/**/*.spec.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/integration/**/*.int-spec.ts'],
          globalSetup: ['test/support/global-setup.ts'],
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 60_000,
          env: {
            DATABASE_URL: TEST_DATABASE_URL,
            JWT_SECRET: 'test-secret-with-at-least-32-characters',
            JWT_ACCESS_EXPIRES_IN: '15m',
            REFRESH_TOKEN_EXPIRES_IN_DAYS: '7',
            FRONTEND_URL: 'http://localhost:5173',
            // Las pruebas inician sesión muchas veces seguidas; el límite se prueba en auth-rate-limit.
            AUTH_RATE_LIMIT: '1000',
          },
        },
      },
    ],
  },
});
