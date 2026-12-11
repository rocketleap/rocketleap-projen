import { TextFile } from 'projen';
import { NodeProject } from 'projen/lib/javascript/node-project';

/**
 * Project options that disable projen's built-in test runner so {@link configureTesting} owns it.
 */
export const TESTING_CONFIGURATION = {
  jest: false,
};

/**
 * Configures Rocketleap testing for a project.
 *
 * Writes `vitest.config.ts`, adds the `test`, `test:ci`, `test:watch` and `test:update-snapshots`
 * scripts, and runs the tests as part of the projen `test` task.
 */
export function configureTesting(project: NodeProject): void {
  const file = new TextFile(project, 'vitest.config.ts');
  if (file.marker) {
    file.addLine(`// ${file.marker}`);
  }
  file.addLine("import { defineConfig } from 'vitest/config';");
  file.addLine('');
  file.addLine('export default defineConfig({');
  file.addLine('  resolve: {');
  file.addLine("    extensions: ['.ts', '.mts', '.tsx', '.js', '.mjs', '.cjs', '.json'],");
  file.addLine('  },');
  file.addLine('  test: {');
  file.addLine("    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],");
  file.addLine("    exclude: ['**/node_modules/**', '**/dist/**', '**/lib/**', '**/cdk.out/**'],");
  file.addLine('    clearMocks: true,');
  file.addLine('    testTimeout: 30_000,');
  file.addLine('    hookTimeout: 30_000,');
  file.addLine('  },');
  file.addLine('});');

  project.addDevDeps('vitest@^5', 'vite@^8');
  project.addScripts({
    'test': 'vitest run',
    'test:ci': 'vitest run',
    'test:watch': 'vitest',
    'test:update-snapshots': 'vitest run -u',
  });
  project.testTask.exec('vitest run');
  project.root.annotateGenerated('*.snap');
  project.npmignore?.exclude('/vitest.config.ts');
}
