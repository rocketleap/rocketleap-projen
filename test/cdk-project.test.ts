import { readFileSync } from 'node:fs';
import { Testing } from 'projen';
import { CdkFeatureFlags } from 'projen/lib/awscdk';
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
  ['Platform', RocketleapPlatformCdkProject],
  ['Workload', RocketleapWorkloadCdkProject],
])('%s project emits JavaScript before the CDK app runs', (_, Project) => {
  const project = new Project({
    company: 'test',
    project: 'test-cdk',
    pipeline: { stages: [{ environment: 'test' }, { environment: 'prod', promotion: true }] },
  });
  const snapshot = Testing.synth(project);
  const tasks = (snapshot['.projen/tasks.json'] as { tasks: Record<string, { steps?: { exec?: string }[] }> }).tasks;
  const scripts = (snapshot['package.json'] as { scripts: Record<string, string> }).scripts;

  test('compile task runs tsc', () => {
    expect(tasks.compile.steps?.map((step) => step.exec)).toContainEqual(expect.stringMatching(/^tsc\b/));
  });

  test.each(['synth', 'list', 'bootstrap', 'diff', 'diff:ci', 'synth:ci', 'deploy', 'destroy', 'destroy:ci'])(
    '%s script compiles before running cdk',
    (script) => {
      expect(scripts[script]).toMatch(/^tsc\b.*&&.*\bcdk /);
    },
  );

  test.each([
    ['deploy:ci', 'cdk deploy --concurrency 10 --ci --all --require-approval never --app "$0";'],
    ['build', 'tsc'],
  ])('%s script is unchanged', (script, expected) => {
    expect(scripts[script]).toBe(expected);
  });
});

test('Library project compile task is untouched', () => {
  const project = new RocketleapLibraryCdkProject({ company: 'rocketleap', project: 'building-blocks-cdk' });
  const tasks = (Testing.synth(project)['.projen/tasks.json'] as { tasks: Record<string, { steps?: unknown[] }> })
    .tasks;
  expect(tasks.compile.steps).toEqual([{ execArgs: ['tsc', '--build'] }]);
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
    jest.restoreAllMocks();
  });

  test('default writes every recommended flag', () => {
    expect(Object.keys(RECOMMENDED).length).toBeGreaterThan(0);
    expect(cdkContext()).toEqual(RECOMMENDED);
  });

  test('recommendedFeatureFlags: true equals the default', () => {
    expect(cdkContext({ recommendedFeatureFlags: true })).toEqual(cdkContext());
  });

  test('recommendedFeatureFlags: false omits context from cdk.json', () => {
    const spy = jest.spyOn(CdkFeatureFlags.V2, 'fromLocalAwsCdkLib');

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
    const spy = jest.spyOn(CdkFeatureFlags.V2, 'fromLocalAwsCdkLib');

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
      jest
        .spyOn(CdkFeatureFlags.V2, 'fromLocalAwsCdkLib')
        .mockReturnValue({ flags: { ...RECOMMENDED, [KEY]: 'weak' } });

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
      jest
        .spyOn(CdkFeatureFlags.V2, 'fromLocalAwsCdkLib')
        .mockReturnValue({ flags: { ...RECOMMENDED, [KEY]: 'weak' } });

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
