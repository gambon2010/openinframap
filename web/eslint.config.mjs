import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  eslint.configs.recommended,
  tseslint.configs.recommended,
  eslintPluginPrettierRecommended,
  {
    "rules": {
      "@typescript-eslint/no-explicit-any": "off",
    }
  },
  // Fork: its interface is in React (docs/FORK_ARCHITECTURE.md).
  { files: ['src/fork/**/*.{ts,tsx}'], ...reactHooks.configs.flat.recommended }
);
