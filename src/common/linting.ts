import { JsonFile } from 'projen';
import { NodeProject } from 'projen/lib/javascript/node-project';

/**
 * Options for {@link configureLinting}.
 */
export interface LintingOptions {
  /**
   * The tsconfig that provides type information to type-aware lint rules.
   *
   * Pass the project's dev tsconfig (`project.tsconfigDev.fileName`) so tests are covered.
   */
  readonly tsconfigDevFile: string;

  /**
   * Additional paths excluded from linting.
   *
   * @default - none
   */
  readonly extraIgnorePatterns?: string[];
}

/**
 * Project options that disable projen's built-in linting so {@link configureLinting} owns it.
 */
export const LINTING_CONFIGURATION = {
  eslint: false,
};

/**
 * The `@typescript-eslint/recommended` rule set, keyed by linter rule name.
 */
const RECOMMENDED_RULES: Record<string, string> = {
  'typescript/ban-ts-comment': 'error',
  'no-array-constructor': 'error',
  'typescript/no-duplicate-enum-values': 'error',
  'typescript/no-empty-object-type': 'error',
  'typescript/no-explicit-any': 'error',
  'typescript/no-extra-non-null-assertion': 'error',
  'typescript/no-misused-new': 'error',
  'typescript/no-namespace': 'error',
  'typescript/no-non-null-asserted-optional-chain': 'error',
  'typescript/no-require-imports': 'error',
  'typescript/no-this-alias': 'error',
  'typescript/no-unnecessary-type-constraint': 'error',
  'typescript/no-unsafe-declaration-merging': 'error',
  'typescript/no-unsafe-function-type': 'error',
  'no-unused-expressions': 'error',
  'no-unused-vars': 'error',
  'typescript/no-wrapper-object-types': 'error',
  'typescript/prefer-as-const': 'error',
  'typescript/prefer-namespace-keyword': 'error',
  'typescript/triple-slash-reference': 'error',
};

/**
 * Type-aware and vitest `correctness` rules outside the typescript-eslint `recommended` and `jest/recommended` sets.
 */
const DISABLED_CORRECTNESS_RULES: Record<string, string> = {
  'typescript/no-base-to-string': 'off',
  'typescript/no-duplicate-type-constituents': 'off',
  'typescript/no-meaningless-void-operator': 'off',
  'typescript/no-misused-spread': 'off',
  'typescript/no-redundant-type-constituents': 'off',
  'typescript/no-useless-default-assignment': 'off',
  'typescript/require-array-sort-compare': 'off',
  'typescript/restrict-template-expressions': 'off',
  'typescript/unbound-method': 'off',
  'vitest/no-conditional-tests': 'off',
  'vitest/no-identical-title': 'off',
  'vitest/prefer-snapshot-hint': 'off',
  'vitest/require-mock-type-parameters': 'off',
  'vitest/require-to-throw-message': 'off',
  'vitest/warn-todo': 'off',
};

const IGNORE_PATTERNS = [
  '*.js',
  '*.d.ts',
  'node_modules/',
  'dist/',
  'lib/',
  'coverage/',
  '*.generated.ts',
  'package.json',
  'tsconfig.json',
  'tsconfig.dev.json',
  'cdk.out/',
  'cdk.json',
  'src/**/*-handler/index.ts',
];

/**
 * Configures Rocketleap linting for a project.
 *
 * Writes `.oxlintrc.json` with type-aware rules, adds the `lint` and `lint:ci` scripts,
 * and runs the `lint:ci` check as part of the projen `test` task.
 */
export function configureLinting(project: NodeProject, options: LintingOptions): void {
  new JsonFile(project, '.oxlintrc.json', {
    marker: false,
    obj: {
      $schema: './node_modules/oxlint/configuration_schema.json',
      plugins: ['typescript', 'import', 'vitest'],
      categories: { correctness: 'error' },
      options: { typeAware: true },
      rules: {
        ...RECOMMENDED_RULES,
        'typescript/no-empty-object-type': 'off',
        'no-unused-vars': ['error', { ignoreRestSiblings: true }],
        'no-shadow': 'error',
        'no-bitwise': 'error',
        'curly': ['error', 'multi-line', 'consistent'],
        'typescript/no-floating-promises': 'error',
        'typescript/return-await': 'error',
        'typescript/dot-notation': 'error',
        'import/no-duplicates': 'error',
        ...DISABLED_CORRECTNESS_RULES,
      },
      overrides: [
        { files: ['*.test.ts'], rules: { 'vitest/expect-expect': 'off' } },
        { files: ['.projenrc.ts'], rules: { 'typescript/no-require-imports': 'off' } },
      ],
      ignorePatterns: [...IGNORE_PATTERNS, ...(options.extraIgnorePatterns ?? [])],
    },
  });

  const lintCi = `oxlint --tsconfig ${options.tsconfigDevFile} --max-warnings=0`;
  project.addDevDeps('oxlint@^1', 'oxlint-tsgolint@^7');
  project.addScripts({
    'lint': `oxlint --tsconfig ${options.tsconfigDevFile} --fix`,
    'lint:ci': lintCi,
  });
  project.testTask.exec(lintCi);
  project.npmignore?.exclude('/.oxlintrc.json');
}
