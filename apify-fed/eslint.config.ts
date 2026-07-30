import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import pluginReact from "eslint-plugin-react";
import { defineConfig } from "eslint/config";

export default defineConfig([
  { files: ["**/*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"], plugins: { js }, extends: ["js/recommended"], languageOptions: { globals: globals.browser } },
  tseslint.configs.recommended,
  pluginReact.configs.flat.recommended,
  {
    settings: {
      react: { version: "19.0" },
    },
    rules: {
      // React 17+ JSX transform 不需要 import React
      "react/react-in-jsx-scope": "off",
      // 非转义字符在 JSX 中的警告过于严格
      "react/no-unescaped-entities": "off",
      // 允许匿名组件
      "react/display-name": "off",
      // 项目广泛使用 any，逐步迁移
      "@typescript-eslint/no-explicit-any": "off",
      // 未使用变量降为 warn（error 过于严格）
      "@typescript-eslint/no-unused-vars": ["warn", {
        argsIgnorePattern: "^_",
        varsIgnorePattern: "^_",
      }],
      // 空代码块降为 warn
      "no-empty": "warn",
      "no-useless-assignment": "warn",
    },
  },
]);
