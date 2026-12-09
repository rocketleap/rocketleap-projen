import { Project, Testing } from 'projen';
import { TypeScriptProject } from 'projen/lib/typescript';
import { RocketleapPlatformCdkProject, RocketleapWorkloadCdkProject } from '../src/cdk-project';
import { JSII_PRE_COMMIT_HOOKS, PreCommitConfig } from '../src/common/pre-commit';

const pipeline = { stages: [{ environment: 'dev' }, { environment: 'prod', promotion: true }] };

const CDK_YAML = `repos:
  - repo: local
    hooks:
      - id: yarn-clean
        name: Clean
        entry: sh -c "CI=true yarn clean"
        language: system
        pass_filenames: false
      - id: yarn-package
        name: Packages
        entry: sh -c "CI=true yarn"
        language: system
        pass_filenames: false
      - id: projen
        name: projen
        entry: sh -c "npx projen && git diff --exit-code"
        language: system
        pass_filenames: false
      - id: yarn-format
        name: Format
        entry: sh -c "CI=true yarn format:ci"
        language: system
        pass_filenames: false
      - id: yarn-lint
        name: Lint
        entry: sh -c "CI=true yarn lint:ci"
        language: system
        pass_filenames: false
      - id: yarn-build
        name: Build
        entry: sh -c "CI=true yarn build"
        language: system
        pass_filenames: false
      - id: yarn-test
        name: Tests
        entry: sh -c "CI=true yarn test:ci"
        language: system
        pass_filenames: false
`;

const JSII_YAML = `repos:
  - repo: local
    hooks:
      - id: release
        name: Release
        entry: sh -c "npx projen release"
        language: system
        pass_filenames: false
`;

const COMMIT_MSG_HOOK = {
  id: 'commitlint',
  name: 'Commit message',
  entry: 'npx commitlint --edit',
  stages: ['commit-msg'],
};

function platformProject(): RocketleapPlatformCdkProject {
  return new RocketleapPlatformCdkProject({ company: 'acme', project: 'platform-cdk', pipeline });
}

function preCommitYaml(project: Project): string {
  return Testing.synth(project)['.pre-commit-config.yaml'];
}

describe('PreCommitConfig output', () => {
  test('platform project output is unchanged', () => {
    expect(preCommitYaml(platformProject())).toBe(CDK_YAML);
  });

  test('workload project output is unchanged', () => {
    const project = new RocketleapWorkloadCdkProject({ company: 'acme', project: 'my-app-cdk', pipeline });
    expect(preCommitYaml(project)).toBe(CDK_YAML);
  });

  test('JSII hook list output is unchanged', () => {
    const project = new TypeScriptProject({ name: 'jsii-lib', defaultReleaseBranch: 'main' });
    new PreCommitConfig(project, { hooks: JSII_PRE_COMMIT_HOOKS });
    expect(preCommitYaml(project)).toBe(JSII_YAML);
  });

  test('default keys are absent by default', () => {
    const yaml = preCommitYaml(platformProject());
    expect(yaml).not.toContain('default_install_hook_types');
    expect(yaml).not.toContain('default_stages');
    expect(yaml).not.toContain('stages:');
  });
});

describe('PreCommitConfig API', () => {
  test('of() finds the component created by the project', () => {
    const project = platformProject();
    const config = PreCommitConfig.of(project);
    expect(config).toBeInstanceOf(PreCommitConfig);
    expect(config?.path).toBe('.pre-commit-config.yaml');
  });

  test('of() returns undefined when the project has no component', () => {
    const project = new TypeScriptProject({ name: 'plain', defaultReleaseBranch: 'main' });
    expect(PreCommitConfig.of(project)).toBeUndefined();
  });

  test('addHook appends a hook with its stages after the existing hooks', () => {
    const project = platformProject();
    PreCommitConfig.of(project)!.addHook(COMMIT_MSG_HOOK);

    expect(preCommitYaml(project)).toBe(
      `${CDK_YAML}      - id: commitlint
        name: Commit message
        entry: npx commitlint --edit
        language: system
        stages: [commit-msg]
`,
    );
  });

  test('addHook renders stages after pass_filenames', () => {
    const project = new TypeScriptProject({ name: 'jsii-lib', defaultReleaseBranch: 'main' });
    const config = new PreCommitConfig(project, { hooks: [] });
    config.addHook({ id: 'push', name: 'Push', entry: 'true', passFilenames: false, stages: ['pre-push', 'manual'] });

    expect(preCommitYaml(project)).toBe(`repos:
  - repo: local
    hooks:
      - id: push
        name: Push
        entry: true
        language: system
        pass_filenames: false
        stages: [pre-push, manual]
`);
  });

  test('addHook throws on a duplicate id', () => {
    const config = PreCommitConfig.of(platformProject())!;
    expect(() => config.addHook({ id: 'yarn-test', name: 'Again', entry: 'true' })).toThrow(
      'Duplicate pre-commit hook id: yarn-test',
    );
  });

  test('constructor throws on a duplicate id', () => {
    const project = new TypeScriptProject({ name: 'jsii-lib', defaultReleaseBranch: 'main' });
    expect(() => new PreCommitConfig(project, { hooks: [...JSII_PRE_COMMIT_HOOKS, ...JSII_PRE_COMMIT_HOOKS] })).toThrow(
      'Duplicate pre-commit hook id: release',
    );
  });

  test('addHook does not mutate the shared hook list', () => {
    const before = JSII_PRE_COMMIT_HOOKS.length;
    const project = new TypeScriptProject({ name: 'jsii-lib', defaultReleaseBranch: 'main' });
    new PreCommitConfig(project, { hooks: JSII_PRE_COMMIT_HOOKS }).addHook(COMMIT_MSG_HOOK);
    expect(JSII_PRE_COMMIT_HOOKS).toHaveLength(before);
  });

  test('default install hook types and default stages render at the top when set', () => {
    const project = platformProject();
    const config = PreCommitConfig.of(project)!;
    config.addDefaultInstallHookTypes('pre-commit', 'commit-msg');
    config.addDefaultInstallHookTypes('commit-msg');
    config.addDefaultStages('pre-commit');
    config.addHook(COMMIT_MSG_HOOK);

    const yaml = preCommitYaml(project);
    expect(
      yaml.startsWith(
        `default_install_hook_types: [pre-commit, commit-msg]
default_stages: [pre-commit]
repos:
  - repo: local
    hooks:
`,
      ),
    ).toBe(true);
    expect(yaml).toContain('        stages: [commit-msg]\n');
  });

  test('default stages render without default install hook types', () => {
    const project = platformProject();
    PreCommitConfig.of(project)!.addDefaultStages('pre-commit', 'pre-push');
    expect(preCommitYaml(project)).toBe(`default_stages: [pre-commit, pre-push]\n${CDK_YAML}`);
  });
});
