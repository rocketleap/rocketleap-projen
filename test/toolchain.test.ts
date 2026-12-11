import { Project, Testing, typescript } from 'projen';
import { describe, expect, test } from 'vitest';

import * as rl from '../src';
import {
  RocketleapLibraryCdkProject,
  RocketleapPlatformCdkProject,
  RocketleapPlatformMinimalProject,
  RocketleapWorkloadCdkProject,
} from '../src';

const PIPELINE = { stages: [{ environment: 'test' }, { environment: 'prod', promotion: true }] };

const RECOMMENDED_RULES = [
  'typescript/ban-ts-comment',
  'no-array-constructor',
  'typescript/no-duplicate-enum-values',
  'typescript/no-empty-object-type',
  'typescript/no-explicit-any',
  'typescript/no-extra-non-null-assertion',
  'typescript/no-misused-new',
  'typescript/no-namespace',
  'typescript/no-non-null-asserted-optional-chain',
  'typescript/no-require-imports',
  'typescript/no-this-alias',
  'typescript/no-unnecessary-type-constraint',
  'typescript/no-unsafe-declaration-merging',
  'typescript/no-unsafe-function-type',
  'no-unused-expressions',
  'no-unused-vars',
  'typescript/no-wrapper-object-types',
  'typescript/prefer-as-const',
  'typescript/prefer-namespace-keyword',
  'typescript/triple-slash-reference',
];

const DISABLED_CORRECTNESS_RULES = [
  'typescript/no-base-to-string',
  'typescript/no-duplicate-type-constituents',
  'typescript/no-meaningless-void-operator',
  'typescript/no-misused-spread',
  'typescript/no-redundant-type-constituents',
  'typescript/no-useless-default-assignment',
  'typescript/require-array-sort-compare',
  'typescript/restrict-template-expressions',
  'typescript/unbound-method',
  'vitest/no-conditional-tests',
  'vitest/no-identical-title',
  'vitest/prefer-snapshot-hint',
  'vitest/require-mock-type-parameters',
  'vitest/require-to-throw-message',
  'vitest/warn-todo',
];

const REMOVED_DEV_DEPENDENCY =
  /^(eslint.*|@eslint\/.*|@typescript-eslint\/.*|prettier|jest.*|ts-jest|@types\/jest|@swc\/jest|@jest\/.*)$/;

type PackageJson = { scripts: Record<string, string>; devDependencies: Record<string, string>; jest?: unknown };
type Tasks = { tasks: Record<string, { steps?: Array<{ exec?: string }> }> };
type OxlintConfig = { '//'?: unknown; 'categories': unknown; 'options': unknown; 'rules': Record<string, unknown> };
type OxfmtConfig = { '//'?: unknown; 'ignorePatterns': string[] };

const CDK_PROJECTS: Array<[string, () => typescript.TypeScriptProject]> = [
  ['platform', () => new RocketleapPlatformCdkProject({ company: 'test', project: 'test-cdk', pipeline: PIPELINE })],
  ['workload', () => new RocketleapWorkloadCdkProject({ company: 'test', project: 'test-cdk', pipeline: PIPELINE })],
  ['library', () => new RocketleapLibraryCdkProject({ company: 'test', project: 'test-cdk' })],
];

const ALL_PROJECTS: Array<[string, () => Project]> = [
  ...CDK_PROJECTS,
  [
    'minimal',
    () => new RocketleapPlatformMinimalProject({ name: 'test-templates', company: 'test', project: 'test-templates' }),
  ],
];

function synth(factory: () => Project): Record<string, unknown> {
  return Testing.synth(factory());
}

describe('linting', () => {
  test.each(CDK_PROJECTS)('%s project writes .oxlintrc.json without a projen marker', (_, factory) => {
    const snapshot = synth(factory);
    const config = snapshot['.oxlintrc.json'] as OxlintConfig;
    expect(config).toBeDefined();
    expect(config['//']).toBeUndefined();
    expect(config.categories).toEqual({ correctness: 'error' });
    expect(config.options).toEqual({ typeAware: true });
    expect(Object.keys(config.rules)).toEqual(expect.arrayContaining(RECOMMENDED_RULES));
    expect(snapshot['.eslintrc.json']).toBeUndefined();
  });

  test.each(CDK_PROJECTS)('%s project turns off correctness rules outside the recommended sets', (_, factory) => {
    const rules = (synth(factory)['.oxlintrc.json'] as OxlintConfig).rules;
    expect(DISABLED_CORRECTNESS_RULES.filter((rule) => rules[rule] !== 'off')).toEqual([]);
  });

  test.each(CDK_PROJECTS)('%s project lint scripts pass the dev tsconfig', (_, factory) => {
    const project = factory();
    const scripts = (Testing.synth(project)['package.json'] as PackageJson).scripts;
    expect(scripts.lint).toBe(`oxlint --tsconfig ${project.tsconfigDev.fileName} --fix`);
    expect(scripts['lint:ci']).toBe(`oxlint --tsconfig ${project.tsconfigDev.fileName} --max-warnings=0`);
  });

  test.each(CDK_PROJECTS)('%s project dev tsconfig is a valid program for type-aware linting', (_, factory) => {
    const project = factory();
    const devTsconfig = Testing.synth(project)[project.tsconfigDev.fileName] as {
      compilerOptions: Record<string, unknown>;
    };
    expect(devTsconfig.compilerOptions.inlineSourceMap).toBe(true);
    expect(devTsconfig.compilerOptions.sourceMap).toBeUndefined();
  });

  test('library project lint scripts follow a custom dev tsconfig file name', () => {
    const project = new RocketleapLibraryCdkProject({
      company: 'test',
      project: 'test-cdk',
      tsconfigDevFile: 'tsconfig.test.json',
    });
    const scripts = (Testing.synth(project)['package.json'] as PackageJson).scripts;
    expect(scripts.lint).toBe('oxlint --tsconfig tsconfig.test.json --fix');
    expect(scripts['lint:ci']).toBe('oxlint --tsconfig tsconfig.test.json --max-warnings=0');
  });

  test('minimal project has no linting', () => {
    const snapshot = synth(ALL_PROJECTS[3][1]);
    expect(snapshot['.oxlintrc.json']).toBeUndefined();
    expect((snapshot['package.json'] as PackageJson).scripts.lint).toBeUndefined();
  });
});

describe('formatting', () => {
  test.each(ALL_PROJECTS)('%s project writes .oxfmtrc.json and the format scripts', (_, factory) => {
    const snapshot = synth(factory);
    const config = snapshot['.oxfmtrc.json'] as OxfmtConfig;
    expect(config).toBeDefined();
    expect(config['//']).toBeUndefined();
    expect(config).toMatchObject({ printWidth: 120, singleQuote: true, trailingComma: 'all', semi: true });
    expect(config.ignorePatterns).toEqual(expect.arrayContaining(['.projen/', 'tsconfig.projen.json', 'API.md']));
    expect(snapshot['.prettierrc.json']).toBeUndefined();
    expect(snapshot['.prettierignore']).toBeUndefined();

    const scripts = (snapshot['package.json'] as PackageJson).scripts;
    expect(scripts.format).toBe('oxfmt');
    expect(scripts['format:ci']).toBe('oxfmt --check');
  });
});

describe('testing', () => {
  test.each(CDK_PROJECTS)('%s project writes vitest.config.ts resolving TypeScript first', (_, factory) => {
    const config = synth(factory)['vitest.config.ts'] as string;
    expect(config).toBeDefined();
    expect(config).toContain("import { defineConfig } from 'vitest/config';");
    expect(config.indexOf("'.ts'")).toBeLessThan(config.indexOf("'.js'"));
    expect(config).toContain("include: ['src/**/*.test.ts', 'test/**/*.test.ts']");
    expect(config).toContain("'**/lib/**'");
    expect(config).toContain("'**/dist/**'");
    expect(config).toContain('testTimeout: 30_000,');
    expect(config).toContain('hookTimeout: 30_000,');
  });

  test.each(CDK_PROJECTS)('%s project test scripts run vitest', (_, factory) => {
    const pkg = synth(factory)['package.json'] as PackageJson;
    expect(pkg.jest).toBeUndefined();
    expect(pkg.scripts.test).toBe('vitest run');
    expect(pkg.scripts['test:ci']).toBe('vitest run');
    expect(pkg.scripts['test:watch']).toBe('vitest');
    expect(pkg.scripts['test:update-snapshots']).toBe('vitest run -u');
  });

  test.each(CDK_PROJECTS)('%s project test task runs tests, linting and the format check in order', (_, factory) => {
    const project = factory();
    const steps = (Testing.synth(project)['.projen/tasks.json'] as Tasks).tasks.test.steps!.map((s) => s.exec);
    expect(steps).toEqual([
      'vitest run',
      `oxlint --tsconfig ${project.tsconfigDev.fileName} --max-warnings=0`,
      'oxfmt --check',
    ]);
  });

  test('minimal project has no vitest config', () => {
    const snapshot = synth(ALL_PROJECTS[3][1]);
    expect(snapshot['vitest.config.ts']).toBeUndefined();
    expect((snapshot['package.json'] as PackageJson).scripts.test).toBe('projen test');
  });
});

describe('scripts', () => {
  const COMMON_SCRIPTS = ['format', 'format:ci', 'lint', 'lint:ci', 'test', 'test:ci', 'test:update-snapshots'];
  const CDK_APP_SCRIPTS = [
    'build',
    'clean',
    'watch',
    'synth',
    'synth:ci',
    'list',
    'bootstrap',
    'diff',
    'diff:ci',
    'deploy',
    'deploy:ci',
    'destroy',
    'destroy:ci',
  ];
  const LIBRARY_SCRIPTS = ['build', 'clean', 'build:dev'];

  test.each([
    [...CDK_PROJECTS[0], CDK_APP_SCRIPTS],
    [...CDK_PROJECTS[1], CDK_APP_SCRIPTS],
    [...CDK_PROJECTS[2], LIBRARY_SCRIPTS],
  ] as const)('%s project keeps the common scripts and its own scripts', (_, factory, ownScripts) => {
    const scripts = (synth(factory)['package.json'] as PackageJson).scripts;
    expect(Object.keys(scripts)).toEqual(expect.arrayContaining([...COMMON_SCRIPTS, ...ownScripts]));
  });

  test('library project has no CDK CLI scripts', () => {
    const scripts = (synth(CDK_PROJECTS[2][1])['package.json'] as PackageJson).scripts;
    expect(scripts.synth).toBeUndefined();
    expect(scripts.deploy).toBeUndefined();
  });
});

describe('toolchain dependencies', () => {
  test.each(CDK_PROJECTS)('%s project declares the new toolchain', (_, factory) => {
    const devDependencies = (synth(factory)['package.json'] as PackageJson).devDependencies;
    for (const name of ['oxlint', 'oxlint-tsgolint', 'oxfmt', 'vitest', 'vite', 'vitest-mock-extended', '@swc/core']) {
      expect(devDependencies).toHaveProperty([name]);
    }
    expect(Object.keys(devDependencies).filter((name) => REMOVED_DEV_DEPENDENCY.test(name))).toEqual([]);
  });

  test('minimal project declares only the formatter', () => {
    const devDependencies = (synth(ALL_PROJECTS[3][1])['package.json'] as PackageJson).devDependencies;
    expect(devDependencies).toHaveProperty(['oxfmt']);
    for (const name of ['oxlint', 'vitest', 'vite', 'vitest-mock-extended']) {
      expect(devDependencies).not.toHaveProperty([name]);
    }
    expect(Object.keys(devDependencies).filter((name) => REMOVED_DEV_DEPENDENCY.test(name))).toEqual([]);
  });
});

describe('generated file housekeeping', () => {
  test.each(CDK_PROJECTS)('%s project keeps the toolchain config out of the npm package', (_, factory) => {
    const npmignore = synth(factory)['.npmignore'] as string;
    expect(npmignore).toContain('/.oxlintrc.json');
    expect(npmignore).toContain('/.oxfmtrc.json');
    expect(npmignore).toContain('/vitest.config.ts');
  });

  test.each(CDK_PROJECTS)('%s project marks snapshots as generated', (_, factory) => {
    expect(synth(factory)['.gitattributes']).toContain('*.snap linguist-generated');
  });

  test('pre-commit hooks still call the format, lint and test scripts', () => {
    expect(synth(CDK_PROJECTS[0][1])['.pre-commit-config.yaml']).toMatchSnapshot();
  });
});

describe('public API', () => {
  test('exposes the formatting, linting and testing namespaces', () => {
    expect(typeof rl.formatting.configureFormatting).toBe('function');
    expect(typeof rl.linting.configureLinting).toBe('function');
    expect(typeof rl.testing.configureTesting).toBe('function');
    expect(rl).not.toHaveProperty('format');
    expect(rl).not.toHaveProperty('lint');
  });
});
