import { CollectionKind, PrimitiveType } from '@jsii/spec';
import { ProjenStruct, Struct } from '@mrgrain/jsii-struct-builder';
import { cdk, javascript, JsonPatch } from 'projen';

import { ACTIONS_CONFIGURATION } from './src/common/actions';
import { configureFormatting, FORMATTING_CONFIGURATION } from './src/common/formatting';
import { gitIgnore } from './src/common/git';
import { configureLinting, LINTING_CONFIGURATION } from './src/common/linting';
import { JSII_PRE_COMMIT_HOOKS, PreCommitConfig } from './src/common/pre-commit';
import { configureTesting, TESTING_CONFIGURATION } from './src/common/testing';
import { YARN_CONFIGURATION } from './src/common/yarn';

const project = new cdk.JsiiProject({
  name: '@rocketleap/rocketleap-projen',
  repositoryUrl: 'https://github.com/rocketleap/rocketleap-projen',
  author: 'Rocketleap',
  authorAddress: 'info@rocketleap.com',
  licensed: false,

  defaultReleaseBranch: 'main',
  majorVersion: 1,
  releaseToNpm: true,
  npmAccess: javascript.NpmAccess.PUBLIC,

  projenrcTs: true,
  projenVersion: '^0.101.9',

  // Pin the CI node version instead of inheriting `lts/*`, which silently
  // moves to the next LTS line every October. See Roadmap#148.
  workflowNodeVersion: '24',

  workflowBootstrapSteps: ACTIONS_CONFIGURATION.workflowBootstrapSteps,

  peerDeps: ['projen@^0.101.9', 'constructs@^10.5.0'],
  devDeps: ['@mrgrain/jsii-struct-builder', 'aws-cdk-lib'],
  bundledDeps: [],

  ...YARN_CONFIGURATION,
  ...LINTING_CONFIGURATION,
  ...FORMATTING_CONFIGURATION,
  ...TESTING_CONFIGURATION,
  gitignore: gitIgnore(),
});
project.testTask.prependExec('tsc -p test/tsconfig.json');
configureTesting(project);
configureLinting(project, { tsconfigDevFile: project.tsconfigDev.fileName });
configureFormatting(project);
new PreCommitConfig(project, { hooks: JSII_PRE_COMMIT_HOOKS });

project.release?.publisher.publishToNpm({
  registry: 'registry.npmjs.org',
  npmProvenance: true,
  prePublishSteps: ACTIONS_CONFIGURATION.npmPrePublishSteps,
  postPublishSteps: [
    {
      name: 'Release to GitHub',
      run: 'npx -p publib@latest publib-npm',
      env: {
        NPM_DIST_TAG: 'latest',
        NPM_REGISTRY: 'npm.pkg.github.com',
        NPM_TOKEN: '${{ secrets.GITHUB_TOKEN }}',
      },
    },
  ],
});

project.tryFindObjectFile('.github/workflows/release.yml')?.patch(
  JsonPatch.add('/jobs/release_npm/permissions', {
    'id-token': 'write',
    'contents': 'read',
    'packages': 'write',
  }),
);

new ProjenStruct(project, { name: 'RocketleapCdkProjectOptions', filePath: 'src/cdk-project-options.generated.ts' })
  .mixin(Struct.fromFqn('projen.awscdk.AwsCdkTypeScriptAppOptions'))
  .omit('cdkVersion')
  .omit('name')
  .omit('defaultReleaseBranch')
  .add({
    name: 'company',
    type: { primitive: PrimitiveType.String },
    docs: {
      summary: 'The company identifier used for package scoping.',
      example: "'rocketleap'",
    },
  })
  .add({
    name: 'project',
    type: { primitive: PrimitiveType.String },
    docs: {
      summary: 'The project name.',
      example: "'root-cdk'",
    },
  })
  .add({
    name: 'cdkVersion',
    optional: true,
    type: { primitive: PrimitiveType.String },
    docs: {
      summary: 'The AWS CDK version to use in the project.',
      default: "'LATEST'",
    },
  })
  .add({
    name: 'constructVersion',
    optional: true,
    type: { primitive: PrimitiveType.String },
    docs: {
      summary: 'The constructs library version to use.',
      default: "'LATEST'",
    },
  })
  .add({
    name: 'buildingBlocksVersion',
    optional: true,
    type: { primitive: PrimitiveType.String },
    docs: {
      summary: 'The Rocketleap building blocks CDK version to use.',
      default: "'LATEST'",
    },
  })
  .add({
    name: 'recommendedFeatureFlags',
    optional: true,
    type: { primitive: PrimitiveType.Boolean },
    docs: {
      summary: 'Whether to write the recommended CDK feature flags of the installed `aws-cdk-lib` into `cdk.json`.',
      remarks:
        'Entries in `featureFlags` override individual recommended flags. Set to `false` when migrating an existing CDK app that was never deployed with the recommended flags, so the first deployment does not change resource behaviour; only `featureFlags` and `context` are then written, and individual flags are enabled through `featureFlags`. `context` is always written last. The `@aws-cdk/core:defaultCrossStackReferences` flag is managed like every other flag; pin it through `featureFlags` (e.g. `strong`, or `both` while migrating). Switching an already deployed project to `false` removes flags and can change synthesized templates, so run `cdk diff` before deploying.',
      default: 'true',
    },
  })
  .update('featureFlags', {
    docs: {
      summary: 'CDK feature flags that override individual recommended flags in `cdk.json`.',
      remarks:
        'Merged on top of the recommended flags (or written alone when `recommendedFeatureFlags` is `false`); each entry overrides the recommended value of that flag. Values in `context` override both. Set `@aws-cdk/core:defaultCrossStackReferences` here to pin cross-stack references (e.g. `strong`, or `both` while migrating to the recommended `weak`). Double-check any changes to feature flags in `cdk.json` before deploying.',
      default:
        '- no overrides: the recommended feature flags of the installed `aws-cdk-lib`, or none when `recommendedFeatureFlags` is `false`',
    },
  })
  .add({
    name: 'additionalPreCommitHooks',
    optional: true,
    type: {
      collection: { kind: CollectionKind.Array, elementtype: { fqn: '@rocketleap/rocketleap-projen.PreCommitHook' } },
    },
    docs: {
      summary: 'Additional pre-commit hooks, run after the Rocketleap hooks on the same pre-commit stage.',
      remarks: 'Hook ids must be unique.',
      default: '- no additional hooks',
    },
  })
  .add({
    name: 'githubSettings',
    optional: true,
    type: { primitive: PrimitiveType.Boolean },
    docs: {
      summary: 'Whether to emit `.github/settings.yml` for the Settings GitHub App (https://github.com/apps/settings).',
      remarks:
        'The file holds the Rocketleap repository settings (squash-only merges, branch deleted on merge, auto-merge, default branch `main`) and the `Main` ruleset, with `githubSettingsOptions` applied on top. Setting `githubSettingsOptions` also emits the file unless this is `false`. The file has no effect until the Settings app is installed on the repository; once installed, the app applies it on every push to the default branch and deletes rulesets that are not listed.',
      default: 'false',
    },
  })
  .add({
    name: 'githubSettingsOptions',
    optional: true,
    type: { fqn: '@rocketleap/rocketleap-projen.GitHubSettingsOptions' },
    docs: {
      summary:
        'Overrides and additional sections for `.github/settings.yml`, applied on top of the Rocketleap defaults.',
      default: '- the Rocketleap defaults',
    },
  })
  .add({
    name: 'pipeline',
    type: { fqn: '@rocketleap/rocketleap-projen.PipelineOptions' },
    docs: {
      summary: 'Configuration for the generated CDK pipeline GitHub Actions workflows.',
      remarks:
        'Ordered stages for the generated pipeline workflows. Defaults to PromotionStrategy.PR: stages deploy from main and dev, stages marked promotion: true deploy from production once the promotion pull request is merged. Set PromotionStrategy.DIRECT for the single-branch pipeline.',
    },
  });

new ProjenStruct(project, {
  name: 'RocketleapLibraryCdkProjectOptions',
  filePath: 'src/library-cdk-project-options.generated.ts',
})
  .mixin(Struct.fromFqn('projen.typescript.TypeScriptProjectOptions'))
  .omit('name')
  .omit('defaultReleaseBranch')
  .add({
    name: 'company',
    type: { primitive: PrimitiveType.String },
    docs: {
      summary: 'The company identifier used for package scoping.',
      example: "'rocketleap'",
    },
  })
  .add({
    name: 'project',
    type: { primitive: PrimitiveType.String },
    docs: {
      summary: 'The project name.',
      example: "'building-blocks-cdk'",
    },
  })
  .add({
    name: 'cdkVersion',
    optional: true,
    type: { primitive: PrimitiveType.String },
    docs: {
      summary: 'The AWS CDK version to use as peer dependency.',
      default: "'LATEST'",
    },
  })
  .add({
    name: 'constructVersion',
    optional: true,
    type: { primitive: PrimitiveType.String },
    docs: {
      summary: 'The constructs library version to use as peer dependency.',
      default: "'LATEST'",
    },
  })
  .add({
    name: 'additionalPreCommitHooks',
    optional: true,
    type: {
      collection: { kind: CollectionKind.Array, elementtype: { fqn: '@rocketleap/rocketleap-projen.PreCommitHook' } },
    },
    docs: {
      summary: 'Additional pre-commit hooks, run after the Rocketleap hooks on the same pre-commit stage.',
      remarks: 'Hook ids must be unique.',
      default: '- no additional hooks',
    },
  })
  .add({
    name: 'githubSettings',
    optional: true,
    type: { primitive: PrimitiveType.Boolean },
    docs: {
      summary: 'Whether to emit `.github/settings.yml` for the Settings GitHub App (https://github.com/apps/settings).',
      remarks:
        'The file holds the Rocketleap repository settings (squash-only merges, branch deleted on merge, auto-merge, default branch `main`) and the `Main` ruleset, with `githubSettingsOptions` applied on top. Setting `githubSettingsOptions` also emits the file unless this is `false`. The file has no effect until the Settings app is installed on the repository; once installed, the app applies it on every push to the default branch and deletes rulesets that are not listed.',
      default: 'false',
    },
  })
  .add({
    name: 'githubSettingsOptions',
    optional: true,
    type: { fqn: '@rocketleap/rocketleap-projen.GitHubSettingsOptions' },
    docs: {
      summary:
        'Overrides and additional sections for `.github/settings.yml`, applied on top of the Rocketleap defaults.',
      default: '- the Rocketleap defaults',
    },
  });

project.synth();
