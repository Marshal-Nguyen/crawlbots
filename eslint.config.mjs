import tseslint from 'typescript-eslint';
import next from '@next/eslint-plugin-next';

export default [
  { ignores: ['**/node_modules/**', '**/.next*/**', '**/dist/**'] },
  {
    plugins: { '@next/next': next },
    settings: { next: { rootDir: new URL('./apps/dashboard/', import.meta.url).pathname } },
    rules: { ...next.configs.recommended.rules, ...next.configs['core-web-vitals'].rules },
  },
  {
    files: ['apps/dashboard/src/**/*.{ts,tsx}'],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
  },
];
