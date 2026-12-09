import { Project, Testing } from 'projen';
import { TypeScriptProject } from 'projen/lib/typescript';
import { describe, expect, test } from 'vitest';

import {
  RocketleapLibraryCdkProject,
  RocketleapPlatformCdkProject,
  RocketleapWorkloadCdkProject,
} from '../src/cdk-project';
import { CDK_PRE_COMMIT_HOOKS, JSII_PRE_COMMIT_HOOKS, PreCommitConfig, PreCommitHook } from '../src/common/pre-commit';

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

const ADDITIONAL_HOOK: PreCommitHook = {
  id: 'gitleaks',
  name: 'Secrets',
  entry: 'gitleaks protect --staged',
};

const ADDITIONAL_YAML = `      - id: gitleaks
        name: Secrets
        entry: gitleaks protect --staged
        language: system
`;

function platformProject(additionalPreCommitHooks?: PreCommitHook[]): RocketleapPlatformCdkProject {
  return new RocketleapPlatformCdkProject({
    company: 'acme',
    project: 'platform-cdk',
    pipeline,
    additionalPreCommitHooks,
  });
}

function workloadProject(additionalPreCommitHooks?: PreCommitHook[]): RocketleapWorkloadCdkProject {
  return new RocketleapWorkloadCdkProject({
    company: 'acme',
    project: 'my-app-cdk',
    pipeline,
    additionalPreCommitHooks,
  });
}

function preCommitYaml(project: Project): string {
  return Testing.synth(project)['.pre-commit-config.yaml'];
}

describe('default pre-commit output', () => {
  test('platform project output is unchanged', () => {
    expect(preCommitYaml(platformProject())).toBe(CDK_YAML);
  });

  test('workload project output is unchanged', () => {
    expect(preCommitYaml(workloadProject())).toBe(CDK_YAML);
  });

  test('library project output is unchanged', () => {
    const project = new RocketleapLibraryCdkProject({ company: 'acme', project: 'blocks-cdk' });
    expect(preCommitYaml(project)).toBe(CDK_YAML);
  });

  test('JSII hook list output is unchanged', () => {
    const project = new TypeScriptProject({ name: 'jsii-lib', defaultReleaseBranch: 'main' });
    new PreCommitConfig(project, { hooks: JSII_PRE_COMMIT_HOOKS });
    expect(preCommitYaml(project)).toBe(JSII_YAML);
  });

  test('an empty additionalPreCommitHooks array keeps the output unchanged', () => {
    expect(preCommitYaml(platformProject([]))).toBe(CDK_YAML);
    expect(preCommitYaml(workloadProject([]))).toBe(CDK_YAML);
  });

  test('no hook ever renders stages or install defaults', () => {
    const yaml = preCommitYaml(platformProject([ADDITIONAL_HOOK]));
    expect(yaml).not.toContain('default_install_hook_types');
    expect(yaml).not.toContain('default_stages');
    expect(yaml).not.toContain('stages:');
  });
});

describe('additionalPreCommitHooks', () => {
  test('platform project renders the additional hook after the defaults on the pre-commit stage', () => {
    expect(preCommitYaml(platformProject([ADDITIONAL_HOOK]))).toBe(`${CDK_YAML}${ADDITIONAL_YAML}`);
  });

  test('workload project renders the additional hook after the defaults on the pre-commit stage', () => {
    expect(preCommitYaml(workloadProject([ADDITIONAL_HOOK]))).toBe(`${CDK_YAML}${ADDITIONAL_YAML}`);
  });

  test('library project renders the additional hook after the defaults on the pre-commit stage', () => {
    const project = new RocketleapLibraryCdkProject({
      company: 'acme',
      project: 'blocks-cdk',
      additionalPreCommitHooks: [ADDITIONAL_HOOK],
    });
    expect(preCommitYaml(project)).toBe(`${CDK_YAML}${ADDITIONAL_YAML}`);
  });

  test('multiple additional hooks keep their order', () => {
    const project = workloadProject([
      ADDITIONAL_HOOK,
      { id: 'lockfile', name: 'Lockfile', entry: 'true', passFilenames: false },
    ]);

    expect(preCommitYaml(project)).toBe(`${CDK_YAML}${ADDITIONAL_YAML}      - id: lockfile
        name: Lockfile
        entry: true
        language: system
        pass_filenames: false
`);
  });

  test('an additional hook colliding with a default hook id throws', () => {
    expect(() => platformProject([{ id: 'yarn-test', name: 'Again', entry: 'true' }])).toThrow(
      'Duplicate pre-commit hook id: yarn-test',
    );
  });

  test('two additional hooks with the same id throw', () => {
    expect(() => workloadProject([ADDITIONAL_HOOK, { ...ADDITIONAL_HOOK, name: 'Again' }])).toThrow(
      'Duplicate pre-commit hook id: gitleaks',
    );
  });

  test('duplicate default hooks throw', () => {
    const project = new TypeScriptProject({ name: 'jsii-lib', defaultReleaseBranch: 'main' });
    expect(() => new PreCommitConfig(project, { hooks: [...JSII_PRE_COMMIT_HOOKS, ...JSII_PRE_COMMIT_HOOKS] })).toThrow(
      'Duplicate pre-commit hook id: release',
    );
  });

  test('additional hooks do not mutate the shared hook lists', () => {
    const before = CDK_PRE_COMMIT_HOOKS.length;
    preCommitYaml(platformProject([ADDITIONAL_HOOK]));
    expect(CDK_PRE_COMMIT_HOOKS).toHaveLength(before);
  });
});
