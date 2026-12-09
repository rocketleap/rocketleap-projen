import { JsonFile } from 'projen';
import { NodeProject } from 'projen/lib/javascript/node-project';

/**
 * Options for {@link configureFormatting}.
 */
export interface FormattingOptions {
  /**
   * Additional paths excluded from formatting.
   *
   * @default - none
   */
  readonly extraIgnorePatterns?: string[];
}

/**
 * Project options that disable projen's built-in formatting so {@link configureFormatting} owns it.
 */
export const FORMATTING_CONFIGURATION = {
  prettier: false,
};

const IGNORE_PATTERNS = [
  '**/*.js',
  '**/*.d.ts',
  'dist/',
  'lib/',
  'node_modules/',
  'coverage/',
  '.yarn/',
  '.projen/',
  'package.json',
  'tsconfig.json',
  'tsconfig.dev.json',
  'tsconfig.projen.json',
  '.oxlintrc.json',
  '.oxfmtrc.json',
  'vitest.config.ts',
  '.gitignore',
  '.npmignore',
  '.yarnrc.yml',
  '.pre-commit-config.yaml',
  '.github/',
  '.mergify.yml',
  '*.generated.ts',
  'cdk.json',
  'cdk.out/',
  '.cdk.staging/',
  '.claude/',
  '.pnp.cjs',
  'API.md',
  'LICENSE.md',
];

/**
 * Configures Rocketleap formatting for a project.
 *
 * Writes `.oxfmtrc.json`, adds the `format` and `format:ci` scripts,
 * and runs the format check as part of the projen `test` task.
 */
export function configureFormatting(project: NodeProject, options: FormattingOptions = {}): void {
  new JsonFile(project, '.oxfmtrc.json', {
    marker: false,
    obj: {
      $schema: './node_modules/oxfmt/configuration_schema.json',
      printWidth: 120,
      singleQuote: true,
      trailingComma: 'all',
      semi: true,
      quoteProps: 'consistent',
      sortPackageJson: false,
      sortImports: { ignoreCase: true, newlinesBetween: true },
      ignorePatterns: [...IGNORE_PATTERNS, ...(options.extraIgnorePatterns ?? [])],
    },
  });

  project.addDevDeps('oxfmt@~0.82.0');
  project.addScripts({
    'format': 'oxfmt',
    'format:ci': 'oxfmt --check',
  });
  project.testTask.exec('oxfmt --check');
  project.npmignore?.exclude('/.oxfmtrc.json');
}
