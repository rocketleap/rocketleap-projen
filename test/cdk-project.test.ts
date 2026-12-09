import { Testing } from 'projen';
import { RocketleapLibraryCdkProject, RocketleapPlatformCdkProject, RocketleapWorkloadCdkProject } from '../src';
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
