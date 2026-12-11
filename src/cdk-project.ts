import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { awscdk, JsonPatch, SampleFile, typescript } from 'projen';

import { RocketleapCdkProjectOptions } from './cdk-project-options.generated';
import { configureCdk, createCdkConfiguration } from './common/cdk';
import {
  COMPILE_CONFIGURATION,
  configureCompile,
  configureLibraryCompile,
  LIBRARY_COMPILE_CONFIGURATION,
  projenrcConfiguration,
} from './common/compile';
import { configureFormatting, FORMATTING_CONFIGURATION } from './common/formatting';
import { gitIgnore } from './common/git';
import { addGitHubSettings, ROCKETLEAP_GITHUB_SETTINGS, RocketleapRulesets } from './common/github-settings';
import { configureLinting, LINTING_CONFIGURATION } from './common/linting';
import { CDK_PRE_COMMIT_HOOKS, PreCommitConfig } from './common/pre-commit';
import { configureTesting, TESTING_CONFIGURATION } from './common/testing';
import { addCdkPipelineWorkflows, productionStatusChecks } from './common/workflows';
import { configureTaskPath, createYarnConfiguration } from './common/yarn';
import { addDependabotConfig } from './dependabot';
import { RocketleapLibraryCdkProjectOptions } from './library-cdk-project-options.generated';
import { addRocketleapLicense } from './license';

/**
 * Base projen project for Rocketleap CDK projects.
 *
 * This project type generates a fully configured AWS CDK TypeScript application
 * with Rocketleap's standard configuration including formatting, linting, testing,
 * Yarn Berry, and pre-commit hooks.
 *
 * Projects are ESM, run TypeScript with tsx, and type-check with tsc without emitting JavaScript.
 *
 * Use PlatformCdkProject for platform infrastructure (includes license).
 * Use WorkloadCdkProject for customer workloads (no license).
 */
abstract class RocketleapBaseCdkProject extends awscdk.AwsCdkTypeScriptApp {
  protected readonly company: string;
  protected readonly projectName: string;

  protected constructor(options: RocketleapCdkProjectOptions) {
    const company = options.company;
    const project = options.project;
    const cdkVersion = options.cdkVersion ?? '2.275.0';
    const constructVersion = options.constructVersion ?? '10.8.1';
    const buildingBlocksVersion = options.buildingBlocksVersion ?? '0.111.0';

    super({
      ...options,
      name: `${project}`,
      packageName: `@${company}/${project}`,

      sampleCode: false,
      app: options.app ?? 'yarn tsx bin/main.ts',

      cdkVersion: cdkVersion,
      constructsVersion: constructVersion,
      cdkVersionPinning: true,

      defaultReleaseBranch: 'main',
      githubOptions: {
        mergify: false,
        workflows: false,
      },
      pullRequestTemplate: false,

      licensed: false,
      autoDetectBin: false,

      ...createYarnConfiguration(company),
      ...COMPILE_CONFIGURATION,
      ...LINTING_CONFIGURATION,
      ...FORMATTING_CONFIGURATION,
      ...TESTING_CONFIGURATION,
      ...createCdkConfiguration({
        context: options.context,
        featureFlags: options.featureFlags,
        recommendedFeatureFlags: options.recommendedFeatureFlags,
      }),
      ...projenrcConfiguration(),
      gitignore: gitIgnore(options.gitignore),
    });

    this.company = company;
    this.projectName = project;

    this.package.addField('type', 'module');
    this.deps.removeDependency('ts-node');
    this.tsconfig!.file.addDeletionOverride('compilerOptions.rootDir');
    this.tsconfig!.file.addDeletionOverride('compilerOptions.outDir');

    configureTaskPath(this);
    configureTesting(this);
    configureLinting(this, { tsconfigDevFile: this.tsconfigDev.fileName });
    configureFormatting(this);
    new PreCommitConfig(this, { hooks: [...CDK_PRE_COMMIT_HOOKS, ...(options.additionalPreCommitHooks ?? [])] });
    configureCompile(this);
    configureCdk(this);
    addCdkPipelineWorkflows(this, options.pipeline);
    addGitHubSettings(
      this,
      options.githubSettingsOptions ?? {
        ...ROCKETLEAP_GITHUB_SETTINGS,
        rulesets: [
          RocketleapRulesets.main(),
          RocketleapRulesets.production({ requiredStatusChecks: productionStatusChecks(options.pipeline) }),
        ],
      },
    );

    this.configureCdkJson();

    const devDependencies = [
      '@rocketleap/rocketleap-projen',
      '@types/aws-lambda@8.10.159',
      '@types/js-yaml@4.0.9',
      'vitest-mock-extended@^6',
      'tsx',
    ];
    const dependencies = [
      `@rocketleap/building-blocks-cdk@npm:@${company}/building-blocks-cdk@${buildingBlocksVersion}`,
      `constructs@=${constructVersion}`,
      'source-map-support@^0.5.21',
    ];

    this.package.addDevDeps(...devDependencies);
    this.package.addDeps(...dependencies);
  }

  private configureCdkJson(): void {
    this.cdkConfig.json.patch(JsonPatch.add('/versionReporting', false));
  }

  protected generateSampleProjenrc(projectClass: string): void {
    const rcFile = resolve(this.outdir, '.projenrc.ts');
    if (existsSync(rcFile)) {
      return; // already exists
    }

    new SampleFile(this, '.projenrc.ts', {
      contents: `import { ${projectClass} } from '@rocketleap/rocketleap-projen';

const project = new ${projectClass}({
  company: '${this.company}',
  project: '${this.projectName}',
});

project.synth();
`,
    });
  }
}

/**
 * Projen project for Rocketleap Platform CDK projects.
 *
 * This is for platform infrastructure code (e.g., root-cdk, vpc-cdk, iam-cdk).
 * Includes the Norberhuis Onderneming B.V. license.
 */
export class RocketleapPlatformCdkProject extends RocketleapBaseCdkProject {
  constructor(options: RocketleapCdkProjectOptions) {
    super(options);

    addRocketleapLicense(this);
    this.generateSampleProjenrc('PlatformCdkProject');
  }
}

/**
 * Projen project for customer workload CDK projects.
 *
 * This is for customer-specific workload code that runs on the platform.
 * Does NOT include the platform license.
 */
export class RocketleapWorkloadCdkProject extends RocketleapBaseCdkProject {
  constructor(options: RocketleapCdkProjectOptions) {
    super(options);

    this.generateSampleProjenrc('WorkloadCdkProject');
    addDependabotConfig(this);
  }
}

/**
 * Projen project for Rocketleap CDK construct library projects.
 *
 * This is for CDK construct libraries (e.g., building-blocks-cdk).
 * Includes CDK peer dependencies and publishing configuration for GitHub Packages.
 */
export class RocketleapLibraryCdkProject extends typescript.TypeScriptProject {
  constructor(options: RocketleapLibraryCdkProjectOptions) {
    const company = options.company;
    const project = options.project;
    const cdkVersion = options.cdkVersion ?? '2.275.0';
    const constructVersion = options.constructVersion ?? '10.8.1';

    super({
      ...options,
      name: `@${company}/${project}`,

      defaultReleaseBranch: 'main',
      githubOptions: {
        mergify: false,
        workflows: false,
      },
      pullRequestTemplate: false,

      licensed: false,
      autoDetectBin: false,

      ...createYarnConfiguration(company),
      ...LIBRARY_COMPILE_CONFIGURATION,
      ...LINTING_CONFIGURATION,
      ...FORMATTING_CONFIGURATION,
      ...TESTING_CONFIGURATION,
      ...projenrcConfiguration(),
      gitignore: gitIgnore(options.gitignore),
    });

    configureTaskPath(this);
    configureTesting(this);
    configureLinting(this, { tsconfigDevFile: this.tsconfigDev.fileName });
    configureFormatting(this);
    new PreCommitConfig(this, { hooks: [...CDK_PRE_COMMIT_HOOKS, ...(options.additionalPreCommitHooks ?? [])] });
    configureLibraryCompile(this);
    addGitHubSettings(this, options.githubSettingsOptions);

    this.package.addField('license', 'SEE LICENSE IN LICENSE.md');
    this.package.addField('main', 'dist/index.js');
    this.package.addField('types', 'dist/index.d.ts');
    this.package.addField('files', ['API.md', 'dist/']);
    this.package.addField('publishConfig', {
      registry: 'https://npm.pkg.github.com/',
    });

    this.npmignore?.addPatterns('!/dist');

    this.package.addPeerDeps(`aws-cdk-lib@=${cdkVersion}`, `constructs@=${constructVersion}`);
    this.package.addDevDeps(`aws-cdk-lib@${cdkVersion}`, `constructs@${constructVersion}`, 'vitest-mock-extended@^6');
  }
}
