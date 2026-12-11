import { readFileSync } from 'node:fs';

import { Testing } from 'projen';
import { CdkFeatureFlags } from 'projen/lib/awscdk';
import { afterEach, describe, expect, test, vi } from 'vitest';

import {
  RocketleapCdkProjectOptions,
  RocketleapLibraryCdkProject,
  RocketleapPlatformCdkProject,
  RocketleapWorkloadCdkProject,
} from '../src';
import { PROMOTION_REQUIRED_MESSAGE } from '../src/common/workflows';

test('Platform project does not generate src/main.ts or test/main.test.ts', () => {
  const project = new RocketleapPlatformCdkProject({
    company: 'test',
    project: 'test-cdk',
    pipeline: { stages: [{ environment: 'test' }, { environment: 'prod', promotion: true }] },
  });

  const snapshot = Testing.synth(project);
  expect(snapshot['src/main.ts']).toBeUndefined();
  expect(snapshot['test/main.test.ts']).toBeUndefined();
  expect(snapshot['.projenrc.ts']).toBeDefined();
});

test('Workload project does not generate src/main.ts or test/main.test.ts', () => {
  const project = new RocketleapWorkloadCdkProject({
    company: 'test',
    project: 'test-cdk',
    pipeline: { stages: [{ environment: 'test' }, { environment: 'prod', promotion: true }] },
  });

  const snapshot = Testing.synth(project);
  expect(snapshot['src/main.ts']).toBeUndefined();
  expect(snapshot['test/main.test.ts']).toBeUndefined();
  expect(snapshot['.projenrc.ts']).toBeDefined();
});

test('caller `context` is merged into cdk.json', () => {
  const project = new RocketleapPlatformCdkProject({
    company: 'test',
    project: 'test-cdk',
    pipeline: { stages: [{ environment: 'test' }, { environment: 'prod', promotion: true }] },
    context: {
      '@aws-cdk/aws-lambda:useCdkManagedLogGroup': false,
      'customKey': 'customValue',
    },
  });

  const cdkJson = Testing.synth(project)['cdk.json'] as Record<string, Record<string, unknown>>;
  expect(cdkJson.context['@aws-cdk/aws-lambda:useCdkManagedLogGroup']).toBe(false);
  expect(cdkJson.context.customKey).toBe('customValue');
});

test('a stages-only pipeline fails at construction with the migration message', () => {
  expect(
    () =>
      new RocketleapPlatformCdkProject({
        company: 'test',
        project: 'test-cdk',
        pipeline: { stages: [{ environment: 'test' }] },
      }),
  ).toThrow(PROMOTION_REQUIRED_MESSAGE);
});

test.each([
  ['platform', RocketleapPlatformCdkProject],
  ['workload', RocketleapWorkloadCdkProject],
])('%s project tsconfig files include bin sources with the .ts glob', (_, Project) => {
  const project = new Project({
    company: 'test',
    project: 'test-cdk',
    pipeline: { stages: [{ environment: 'test' }, { environment: 'prod', promotion: true }] },
  });

  const snapshot = Testing.synth(project);
  for (const file of [project.tsconfig!.fileName, project.tsconfigDev.fileName]) {
    const include = (snapshot[file] as { include: string[] }).include;
    expect(include).toContain('bin/**/*.ts');
    expect(include).not.toContain('bin/**/*ts');
  }
});

test.each([
  ['default', undefined],
  ['custom', 'tsconfig.dev.json'],
])('library project build:dev compiles the generated dev tsconfig (%s file name)', (_, tsconfigDevFile) => {
  const project = new RocketleapLibraryCdkProject({
    company: 'rocketleap',
    project: 'building-blocks-cdk',
    tsconfigDevFile,
  });

  const snapshot = Testing.synth(project);
  const buildDev = (snapshot['package.json'] as { scripts: Record<string, string> }).scripts['build:dev'];
  expect(buildDev).toBe(`tsc -p ${project.tsconfigDev.fileName}`);
  expect(snapshot[project.tsconfigDev.fileName]).toBeDefined();
});

describe.each([
  ['platform', RocketleapPlatformCdkProject],
  ['workload', RocketleapWorkloadCdkProject],
])('%s project cdk.json feature flags', (_, Project) => {
  const PIPELINE = { stages: [{ environment: 'test' }, { environment: 'prod', promotion: true }] };
  const RECOMMENDED: Record<string, unknown> = JSON.parse(
    readFileSync(require.resolve('aws-cdk-lib/recommended-feature-flags.json', { paths: [process.cwd()] }), 'utf-8'),
  );

  function cdkContext(options: Partial<RocketleapCdkProjectOptions> = {}): Record<string, unknown> | undefined {
    const project = new Project({ company: 'test', project: 'test-cdk', pipeline: PIPELINE, ...options });
    return (Testing.synth(project)['cdk.json'] as { context: Record<string, unknown> }).context;
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('default writes every recommended flag', () => {
    expect(Object.keys(RECOMMENDED).length).toBeGreaterThan(0);
    expect(cdkContext()).toEqual(RECOMMENDED);
  });

  test('recommendedFeatureFlags: true equals the default', () => {
    expect(cdkContext({ recommendedFeatureFlags: true })).toEqual(cdkContext());
  });

  test('recommendedFeatureFlags: false omits context from cdk.json', () => {
    const spy = vi.spyOn(CdkFeatureFlags.V2, 'fromLocalAwsCdkLib');

    expect(cdkContext({ recommendedFeatureFlags: false })).toBeUndefined();
    expect(spy).not.toHaveBeenCalled();
  });

  test('recommendedFeatureFlags: false with context re-enables exactly those flags', () => {
    expect(
      cdkContext({
        recommendedFeatureFlags: false,
        context: {
          '@aws-cdk/aws-s3:serverAccessLogsUseBucketPolicy': true,
          '@aws-cdk/aws-ec2:restrictDefaultSecurityGroup': true,
        },
      }),
    ).toEqual({
      '@aws-cdk/aws-s3:serverAccessLogsUseBucketPolicy': true,
      '@aws-cdk/aws-ec2:restrictDefaultSecurityGroup': true,
    });
  });

  test.each([
    ['unset', undefined],
    ['true', true],
  ])('featureFlags overrides one recommended flag (recommendedFeatureFlags %s)', (__, recommendedFeatureFlags) => {
    expect(RECOMMENDED['@aws-cdk/aws-ec2:restrictDefaultSecurityGroup']).toBe(true);

    expect(
      cdkContext({
        featureFlags: { flags: { '@aws-cdk/aws-ec2:restrictDefaultSecurityGroup': false } },
        recommendedFeatureFlags,
      }),
    ).toEqual({
      ...RECOMMENDED,
      '@aws-cdk/aws-ec2:restrictDefaultSecurityGroup': false,
    });
  });

  test('featureFlags adds a flag outside the recommended set', () => {
    expect(RECOMMENDED['@acme/custom:flag']).toBeUndefined();

    expect(cdkContext({ featureFlags: { flags: { '@acme/custom:flag': true } } })).toEqual({
      ...RECOMMENDED,
      '@acme/custom:flag': true,
    });
  });

  test('recommendedFeatureFlags: false with featureFlags writes exactly those flags', () => {
    const spy = vi.spyOn(CdkFeatureFlags.V2, 'fromLocalAwsCdkLib');

    expect(
      cdkContext({
        recommendedFeatureFlags: false,
        featureFlags: {
          flags: {
            '@aws-cdk/aws-ec2:restrictDefaultSecurityGroup': true,
            '@aws-cdk/aws-iam:minimizePolicies': false,
          },
        },
      }),
    ).toEqual({
      '@aws-cdk/aws-ec2:restrictDefaultSecurityGroup': true,
      '@aws-cdk/aws-iam:minimizePolicies': false,
    });
    expect(spy).not.toHaveBeenCalled();
  });

  test('default does not change when featureFlags is empty', () => {
    expect(cdkContext({ featureFlags: { flags: {} } })).toEqual(cdkContext());
  });

  test.each([
    ['unset', undefined, RECOMMENDED],
    ['false', false, {}],
  ])('context overrides a flag from featureFlags (recommendedFeatureFlags %s)', (__, recommendedFeatureFlags, base) => {
    expect(
      cdkContext({
        recommendedFeatureFlags,
        featureFlags: { flags: { '@aws-cdk/aws-iam:minimizePolicies': true } },
        context: { '@aws-cdk/aws-iam:minimizePolicies': false },
      }),
    ).toEqual({
      ...base,
      '@aws-cdk/aws-iam:minimizePolicies': false,
    });
  });

  describe('@aws-cdk/core:defaultCrossStackReferences', () => {
    const KEY = '@aws-cdk/core:defaultCrossStackReferences';

    test('default takes the value from the recommended set of the installed aws-cdk-lib', () => {
      expect(cdkContext()?.[KEY]).toEqual(CdkFeatureFlags.V2.fromLocalAwsCdkLib().flags[KEY]);
    });

    test('default writes the recommended weak value when aws-cdk-lib recommends it', () => {
      vi.spyOn(CdkFeatureFlags.V2, 'fromLocalAwsCdkLib').mockReturnValue({ flags: { ...RECOMMENDED, [KEY]: 'weak' } });

      expect(cdkContext()).toEqual({ ...RECOMMENDED, [KEY]: 'weak' });
    });

    test('recommendedFeatureFlags: false does not write the key next to user context', () => {
      expect(cdkContext({ recommendedFeatureFlags: false, context: { customKey: 'x' } })).toEqual({ customKey: 'x' });
    });

    test.each([
      ['strong', undefined, RECOMMENDED],
      ['both', undefined, RECOMMENDED],
      ['strong', false, {}],
      ['both', false, {}],
    ])('featureFlags pins %s (recommendedFeatureFlags %s)', (value, recommendedFeatureFlags, base) => {
      vi.spyOn(CdkFeatureFlags.V2, 'fromLocalAwsCdkLib').mockReturnValue({ flags: { ...RECOMMENDED, [KEY]: 'weak' } });

      expect(cdkContext({ recommendedFeatureFlags, featureFlags: { flags: { [KEY]: value } } })).toEqual({
        ...base,
        [KEY]: value,
      });
    });

    test.each([
      ['unset', undefined],
      ['false', false],
    ])('context overrides featureFlags (recommendedFeatureFlags %s)', (__, recommendedFeatureFlags) => {
      expect(
        cdkContext({
          recommendedFeatureFlags,
          featureFlags: { flags: { [KEY]: 'strong' } },
          context: { [KEY]: 'both' },
        })?.[KEY],
      ).toBe('both');
    });
  });
});

type PackageJson = { type?: string; scripts: Record<string, string>; devDependencies: Record<string, string> };
type TsConfig = { compilerOptions: Record<string, unknown>; include: string[] };
type Tasks = { tasks: Record<string, { env?: Record<string, string>; steps: Record<string, unknown>[] }> };

function expectNoSwc(snapshot: Record<string, unknown>): void {
  expect(JSON.stringify(snapshot)).not.toMatch(/swc/i);
}

function expectIsolatedModules(snapshot: Record<string, unknown>, files: string[]): void {
  for (const file of files) {
    expect((snapshot[file] as TsConfig).compilerOptions.isolatedModules).toBe(true);
  }
}

const CDK_RUNTIME_SCRIPTS = [
  'synth',
  'list',
  'bootstrap',
  'diff',
  'diff:ci',
  'synth:ci',
  'deploy',
  'destroy',
  'destroy:ci',
];

describe.each([
  ['platform', RocketleapPlatformCdkProject],
  ['workload', RocketleapWorkloadCdkProject],
])('%s project runs ESM with tsx and type-checks without emit', (_, Project) => {
  const project = new Project({
    company: 'test',
    project: 'test-cdk',
    pipeline: { stages: [{ environment: 'test' }, { environment: 'prod', promotion: true }] },
  });
  const snapshot = Testing.synth(project);
  const packageJson = snapshot['package.json'] as PackageJson;
  const tasks = snapshot['.projen/tasks.json'] as Tasks;

  test('package.json is an ES module with tsx and without ts-node', () => {
    expect(packageJson.type).toBe('module');
    expect(packageJson.devDependencies).toHaveProperty('tsx');
    expect(packageJson.devDependencies).not.toHaveProperty('ts-node');
  });

  test.each(CDK_RUNTIME_SCRIPTS)('%s script runs the app with yarn tsx', (script) => {
    expect(packageJson.scripts[script]).toContain('--app "yarn tsx ');
    expect(packageJson.scripts[script]).not.toMatch(/ts-node|--swc|--prefer-ts-exts/);
  });

  test('deploy:ci deploys the synthesized assembly without a TypeScript runtime', () => {
    expect(packageJson.scripts['deploy:ci']).toBe(
      'cdk deploy --concurrency 10 --ci --all --require-approval never --app "$0";',
    );
  });

  test('build and watch type-check without emitting, clean is unchanged', () => {
    expect(packageJson.scripts.build).toBe('tsc --noEmit');
    expect(packageJson.scripts.watch).toBe('tsc --noEmit -w');
    expect(packageJson.scripts.clean).toBe('find bin src test -type f \\( -name "*.js" -o -name "*.d.ts" \\) -delete');
  });

  test('tests run with vitest without extra Node options', () => {
    expect(packageJson.scripts.test).toBe('vitest run');
    expect(tasks.tasks.test.env).toBeUndefined();
  });

  test('no SWC in dependencies, configuration or tasks', () => {
    expectNoSwc(snapshot);
  });

  test('tsconfig files enable isolatedModules for single-file transpilers', () => {
    expectIsolatedModules(snapshot, [project.tsconfig!.fileName, project.tsconfigDev.fileName]);
  });

  test('projen default task runs .projenrc.ts with tsx', () => {
    expect(tasks.tasks.default.steps).toEqual([{ execArgs: ['tsx', '.projenrc.ts'] }]);
  });

  test('cdk.json runs the app with yarn tsx', () => {
    expect((snapshot['cdk.json'] as { app: string }).app).toBe('yarn tsx bin/main.ts');
  });

  test('tsconfig.json targets ESM with bundler resolution and no emit', () => {
    const tsconfig = snapshot[project.tsconfig!.fileName] as TsConfig;
    expect(tsconfig.compilerOptions).toMatchObject({ noEmit: true, module: 'ESNext', moduleResolution: 'bundler' });
    expect(tsconfig.compilerOptions).not.toHaveProperty('rootDir');
    expect(tsconfig.compilerOptions).not.toHaveProperty('outDir');
    expect(tsconfig.include).toEqual(['src/**/*.ts', 'bin/**/*.ts']);
  });

  test('dev tsconfig targets ESM with bundler resolution and no emit', () => {
    const tsconfigDev = snapshot[project.tsconfigDev.fileName] as TsConfig;
    expect(tsconfigDev.compilerOptions).toMatchObject({ noEmit: true, module: 'ESNext', moduleResolution: 'bundler' });
    expect(tsconfigDev.compilerOptions).not.toHaveProperty('outDir');
    expect(tsconfigDev.include).toEqual(expect.arrayContaining(['src/**/*.ts', 'bin/**/*.ts', 'test/**/*.ts']));
  });

  test('runtime and module configuration matches the snapshot', () => {
    expect({
      'package.json': { type: packageJson.type, scripts: packageJson.scripts },
      'tsconfig.json': snapshot[project.tsconfig!.fileName],
      '.projen/tasks.json': { default: tasks.tasks.default, test: tasks.tasks.test },
      'cdk.json': { app: (snapshot['cdk.json'] as { app: string }).app },
    }).toMatchSnapshot();
  });
});

test('library project keeps CommonJS output to dist and runs .projenrc.ts with tsx', () => {
  const project = new RocketleapLibraryCdkProject({
    company: 'rocketleap',
    project: 'building-blocks-cdk',
  });

  const snapshot = Testing.synth(project);
  const packageJson = snapshot['package.json'] as PackageJson;
  const tasks = snapshot['.projen/tasks.json'] as Tasks;
  const tsconfig = snapshot[project.tsconfig!.fileName] as TsConfig;
  expect(packageJson.type).toBeUndefined();
  expect(tsconfig.compilerOptions).toMatchObject({ outDir: 'dist', module: 'NodeNext' });
  expect(tsconfig.compilerOptions).not.toHaveProperty('noEmit');
  expect(tasks.tasks.default.steps).toEqual([{ execArgs: ['tsx', '.projenrc.ts'] }]);
  expectNoSwc(snapshot);
  expectIsolatedModules(snapshot, [project.tsconfig!.fileName, project.tsconfigDev.fileName]);
});

describe.each([
  ['platform', RocketleapPlatformCdkProject],
  ['workload', RocketleapWorkloadCdkProject],
])('%s project cdk app', (_, Project) => {
  test.each([
    ['default', undefined, 'yarn tsx bin/main.ts'],
    ['user-supplied', 'yarn tsx bin/custom-app.ts', 'yarn tsx bin/custom-app.ts'],
  ])('cdk.json keeps the %s app', (__, app, expected) => {
    const project = new Project({
      company: 'test',
      project: 'test-cdk',
      pipeline: { stages: [{ environment: 'test' }, { environment: 'prod', promotion: true }] },
      app,
    });

    expect((Testing.synth(project)['cdk.json'] as { app: string }).app).toBe(expected);
  });
});
