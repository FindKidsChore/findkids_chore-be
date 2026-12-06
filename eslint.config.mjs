import tseslint from "typescript-eslint";

// Nest apps keep their own typed configs; shared packages need a root fallback
// when lint-staged invokes ESLint for files outside those apps.
export default tseslint.config({
  files: ["packages/**/*.ts"],
  extends: [...tseslint.configs.recommended],
  languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } },
});
