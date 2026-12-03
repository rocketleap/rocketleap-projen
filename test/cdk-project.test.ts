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

type PackageJson = {
  type?: string;
  scripts: Record<string, string>;
  devDependencies: Record<string, string>;
  jest: { extensionsToTreatAsEsm?: string[] };
};
type TsConfig = { compilerOptions: Record<string, unknown>; include: string[] };
type Tasks = { tasks: Record<string, { env?: Record<string, string>; steps: Record<string, unknown>[] }> };

const JEST_ESM_NODE_OPTIONS = '--experimental-vm-modules --disable-warning=ExperimentalWarning';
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

  test.each(['test', 'test:ci', 'test:update-snapshots'])('%s script runs Jest with vm modules enabled', (script) => {
    expect(packageJson.scripts[script]).toMatch(new RegExp(`^NODE_OPTIONS='${JEST_ESM_NODE_OPTIONS}' jest`));
  });

  test('Jest treats TypeScript files as ESM', () => {
    expect(packageJson.jest.extensionsToTreatAsEsm).toEqual(['.ts']);
  });

  test.each(['test', 'test:watch'])('projen %s task runs Jest with vm modules enabled', (task) => {
    expect(tasks.tasks[task].env).toEqual({ NODE_OPTIONS: JEST_ESM_NODE_OPTIONS });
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
      'package.json': {
        type: packageJson.type,
        scripts: packageJson.scripts,
        jest: packageJson.jest,
      },
      'tsconfig.json': snapshot[project.tsconfig!.fileName],
      '.projen/tasks.json': {
        'default': tasks.tasks.default,
        'test': tasks.tasks.test,
        'test:watch': tasks.tasks['test:watch'],
      },
      'cdk.json': { app: (snapshot['cdk.json'] as { app: string }).app },
    }).toMatchSnapshot();
  });
});

test('library project keeps CommonJS output to dist and plain Jest', () => {
  const project = new RocketleapLibraryCdkProject({
    company: 'rocketleap',
    project: 'building-blocks-cdk',
  });

  const snapshot = Testing.synth(project);
  const packageJson = snapshot['package.json'] as PackageJson;
  const tasks = snapshot['.projen/tasks.json'] as Tasks;
  const tsconfig = snapshot[project.tsconfig!.fileName] as TsConfig;
  expect(packageJson.type).toBeUndefined();
  expect(packageJson.scripts.test).toBe('jest');
  expect(packageJson.scripts['test:ci']).toBe('jest --ci');
  expect(packageJson.jest.extensionsToTreatAsEsm).toBeUndefined();
  expect(tasks.tasks.test.env).toBeUndefined();
  expect(tsconfig.compilerOptions).toMatchObject({ outDir: 'dist', module: 'NodeNext' });
  expect(tsconfig.compilerOptions).not.toHaveProperty('noEmit');
  expect(tasks.tasks.default.steps).toEqual([{ execArgs: ['tsx', '.projenrc.ts'] }]);
});
