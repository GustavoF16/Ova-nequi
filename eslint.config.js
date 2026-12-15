// @ts-check
// Flat configuration for ESLint 9, equivalent to the previous .eslintrc.json.
// The angular-eslint configs are base objects without `files`, so they are merged
// into file-scoped configs instead of using `extends`.
const angular = require('angular-eslint');

const [tsBase, tsRecommended] = angular.configs.tsRecommended;
const [templateBase, templateRecommended] = angular.configs.templateRecommended;

module.exports = [
  { ignores: ['projects/**/*', 'www/**', 'dist/**', 'coverage/**', '.angular/**'] },
  {
    files: ['**/*.ts'],
    ...tsBase,
    ...tsRecommended,
    processor: angular.processInlineTemplates,
    rules: {
      ...tsRecommended.rules,
      // The v22 migration pins ChangeDetectionStrategy.Eager to keep the pre-v22
      // behaviour. Moving to OnPush is a separate refactor that must be validated
      // page by page, so the new rule is disabled for now.
      '@angular-eslint/prefer-on-push-component-change-detection': 'off',
      '@angular-eslint/component-class-suffix': ['error', { suffixes: ['Page', 'Component'] }],
      '@angular-eslint/component-selector': ['error', { type: 'element', prefix: 'app', style: 'kebab-case' }],
      '@angular-eslint/directive-selector': ['error', { type: 'attribute', prefix: 'app', style: 'camelCase' }],
    },
  },
  {
    files: ['**/*.html'],
    ...templateBase,
    ...templateRecommended,
  },
];
