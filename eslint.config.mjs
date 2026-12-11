import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig([
  globalIgnores(['.session-tree/**', 'coverage/**']),
  {
    ...js.configs.recommended,
    files: ['**/*.mjs'],
    languageOptions: { globals: globals.nodeBuiltin },
  },
  {
    files: ['core/**/*.ts', 'plugin/**/*.ts', 'tests/**/*.ts'],
    extends: [tseslint.configs.recommended],
  },
])
