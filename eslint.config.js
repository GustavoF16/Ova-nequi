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
