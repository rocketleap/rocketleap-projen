import { CollectionKind, PrimitiveType } from '@jsii/spec';
import { ProjenStruct, Struct } from '@mrgrain/jsii-struct-builder';
import { cdk, javascript, JsonPatch } from 'projen';
import { ACTIONS_CONFIGURATION } from './src/common/actions';
import { configureEsLint, ESLINT_CONFIGURATION } from './src/common/eslint';
import { gitIgnore } from './src/common/git';
import { configurePackageJson } from './src/common/package-json';
import { JSII_PRE_COMMIT_HOOKS, PreCommitConfig } from './src/common/pre-commit';
import { PRETTIER_CONFIGURATION } from './src/common/prettier';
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

  workflowBootstrapSteps: ACTIONS_CONFIGURATION.workflowBootstrapSteps,

  peerDeps: ['projen@^0.101.9', 'constructs@^10.5.0'],
  devDeps: ['@mrgrain/jsii-struct-builder', 'aws-cdk-lib'],
  bundledDeps: [],

  ...YARN_CONFIGURATION,
  ...ESLINT_CONFIGURATION,
  ...PRETTIER_CONFIGURATION,
  gitignore: gitIgnore(),
});
configureEsLint(project.eslint!);
new PreCommitConfig(project, { hooks: JSII_PRE_COMMIT_HOOKS });
configurePackageJson(project, {});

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
      summary: 'Additional pre-commit hooks, run on the commit-msg stage after the Rocketleap hooks.',
      remarks:
        'The Rocketleap hooks stay on the pre-commit stage. When set, `pre-commit install` installs the commit-msg hook type automatically (requires pre-commit >= 3.2.0). Hook ids must be unique.',
      default: '- no additional hooks',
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
      summary: 'Additional pre-commit hooks, run on the commit-msg stage after the Rocketleap hooks.',
      remarks:
        'The Rocketleap hooks stay on the pre-commit stage. When set, `pre-commit install` installs the commit-msg hook type automatically (requires pre-commit >= 3.2.0). Hook ids must be unique.',
      default: '- no additional hooks',
    },
  });

project.synth();
