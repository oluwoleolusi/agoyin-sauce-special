import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig([
  globalIgnores([
    'dist',
    'coverage',
    'supabase/.temp',
    'supabase/.branches',
    // Copies kept for restoring the pre-Christmas homepage; not part of the app.
    'restore-points',
    // Deno entry points (npm: specifiers, Deno globals). Their logic lives in
    // supabase/functions/_shared/*, which is linted and tested here.
    'supabase/functions/*/index.ts',
    'supabase/functions/_shared/supabase-deps.ts',
  ]),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Typed fetch helpers (readJson<T>, callRpc<T>) intentionally use a
      // single type parameter to state the expected response shape.
      '@typescript-eslint/no-unnecessary-type-parameters': 'off',
    },
  },
  {
    // Route table module, not a hot-reloaded component module.
    files: ['src/router.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  {
    files: ['**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  prettier,
])
