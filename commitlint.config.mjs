/** Commit messages follow Conventional Commits. See CONTRIBUTING.md. */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [
      2,
      'always',
      [
        'feat',
        'fix',
        'docs',
        'style',
        'refactor',
        'perf',
        'test',
        'build',
        'ci',
        'chore',
        'revert',
      ],
    ],
    // A scope is optional. When given, it should be one of these (a warning, not a block).
    'scope-enum': [
      1,
      'always',
      [
        'server',
        'dashboard',
        'sdk',
        'node',
        'shared',
        'integration',
        'docker',
        'deps',
        'docs',
        'ci',
        'release',
      ],
    ],
    'subject-case': [2, 'never', ['start-case', 'pascal-case', 'upper-case']],
    'header-max-length': [2, 'always', 100],
  },
};
