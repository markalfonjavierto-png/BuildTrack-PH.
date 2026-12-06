import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'data/**/*', 'uploads/**/*', 'backups/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
