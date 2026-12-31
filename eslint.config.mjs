import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/out-tsc/**',
      '**/node_modules/**',
      '**/dev-dist/**',
      '**/test-results/**',
      '**/playwright-report/**',
      'apps/web/public/live2d/**', // Live2D's licensed runtime and model, local-only
      '**/test/fixtures/**',
      'apps/android/**', // Kotlin app: Gradle lint, not ESLint
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      // README and repo text are untrusted: never render raw HTML (R14).
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message:
            'Raw HTML is banned. Render repository text as plain text (R14).',
        },
      ],
    },
  },
  {
    files: ['apps/web/**/*.tsx', 'apps/web/**/*.ts'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // 2026-12-31: a test failed only on GitHub, by 0.06 px, because the browser rounds positions.
    files: ['apps/web/e2e/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...[
          "CallExpression[callee.property.name=/^toBe(Less|Greater)ThanOrEqual$/]:has(CallExpression[callee.name='expect'] Identifier[name=/^(x|y|left|right|top|bottom)$/]):not(:has(Identifier[name='abs']))",
          'BinaryExpression[operator=/^[<>]=$/]:has(Identifier[name=/^(x|y|left|right|top|bottom)$/])',
        ].map((selector) => ({
          selector,
          message:
            'Positions differ by part of a pixel between computers. Allow one: toBeLessThan(limit + 1) or toBeGreaterThan(limit - 1).',
        })),
      ],
    },
  },
);
