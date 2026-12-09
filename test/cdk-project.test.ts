import { readFileSync } from 'node:fs';
import { Testing } from 'projen';
import { CdkFeatureFlags } from 'projen/lib/awscdk';
import {
  CrossStackReferences,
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

test('caller `context` is merged into cdk.json alongside crossStackReferences', () => {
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
  expect(cdkJson.context['@aws-cdk/core:defaultCrossStackReferences']).toBeDefined();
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

  function cdkContext(options: Partial<RocketleapCdkProjectOptions> = {}): Record<string, unknown> {
    const project = new Project({ company: 'test', project: 'test-cdk', pipeline: PIPELINE, ...options });
    return (Testing.synth(project)['cdk.json'] as { context: Record<string, unknown> }).context;
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('default writes every recommended flag', () => {
    expect(Object.keys(RECOMMENDED).length).toBeGreaterThan(0);
    expect(cdkContext()).toEqual({
      ...RECOMMENDED,
      '@aws-cdk/core:defaultCrossStackReferences': CrossStackReferences.BOTH,
    });
  });

  test('recommendedFeatureFlags: true equals the default', () => {
    expect(cdkContext({ recommendedFeatureFlags: true })).toEqual(cdkContext());
  });

  test('recommendedFeatureFlags: false writes only defaultCrossStackReferences', () => {
    const spy = jest.spyOn(CdkFeatureFlags.V2, 'fromLocalAwsCdkLib');

    expect(cdkContext({ recommendedFeatureFlags: false })).toEqual({
      '@aws-cdk/core:defaultCrossStackReferences': CrossStackReferences.BOTH,
    });
    expect(spy).not.toHaveBeenCalled();
  });

  test('recommendedFeatureFlags: false keeps an explicit crossStackReferences', () => {
    expect(cdkContext({ recommendedFeatureFlags: false, crossStackReferences: CrossStackReferences.STRONG })).toEqual({
      '@aws-cdk/core:defaultCrossStackReferences': CrossStackReferences.STRONG,
    });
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
      '@aws-cdk/core:defaultCrossStackReferences': CrossStackReferences.BOTH,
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
      '@aws-cdk/core:defaultCrossStackReferences': CrossStackReferences.BOTH,
    });
  });

  test('featureFlags adds a flag outside the recommended set', () => {
    expect(RECOMMENDED['@acme/custom:flag']).toBeUndefined();

    expect(cdkContext({ featureFlags: { flags: { '@acme/custom:flag': true } } })).toEqual({
      ...RECOMMENDED,
      '@acme/custom:flag': true,
      '@aws-cdk/core:defaultCrossStackReferences': CrossStackReferences.BOTH,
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
      '@aws-cdk/core:defaultCrossStackReferences': CrossStackReferences.BOTH,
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
      '@aws-cdk/core:defaultCrossStackReferences': CrossStackReferences.BOTH,
    });
  });
});
