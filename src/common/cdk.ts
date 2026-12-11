import { CdkConfigCommonOptions, CdkFeatureFlags, ICdkFeatureFlags } from 'projen/lib/awscdk';
import { NodeProject } from 'projen/lib/javascript/node-project';

/**
 * npm scripts that run the CDK CLI against a CDK application project.
 */
const CDK_SCRIPTS = {
  'synth': 'cdk synth --output cdk.out/$0/ --app "yarn ts-node --swc --prefer-ts-exts bin/$0.ts";',
  'list': 'cdk list --output cdk.out/$0/ --app "yarn ts-node --swc --prefer-ts-exts bin/$0.ts";',
  'bootstrap': 'cdk bootstrap --output cdk.out/$0/ --app "yarn ts-node --swc --prefer-ts-exts bin/$0.ts";',
  'diff': 'cdk diff --output cdk.out/$0/ -e --app "yarn ts-node --swc --prefer-ts-exts bin/$0.ts" ${1:-};',
  'diff:ci': 'cdk diff --ci --app "yarn ts-node --swc --prefer-ts-exts $0";',
  'synth:ci': 'cdk synth --ci --app "yarn ts-node --swc --prefer-ts-exts $0" --quiet;',
  'deploy':
    'cdk deploy --concurrency 10 --require-approval never --output cdk.out/$0/ -e --app "yarn ts-node --swc --prefer-ts-exts bin/$0.ts" ${1:---all};',
  'deploy:ci': 'cdk deploy --concurrency 10 --ci --all --require-approval never --app "$0";',
  'destroy': 'cdk destroy --output cdk.out/$0/ -e --app "yarn ts-node --swc --prefer-ts-exts bin/$0.ts" ${1:---all};',
  'destroy:ci': 'cdk destroy --ci -f --all --output cdk.out/$0/ --app  "yarn  ts-node --swc --prefer-ts-exts $0";',
};

export interface CdkConfigurationOptions {
  readonly context?: Record<string, unknown>;
  readonly featureFlags?: ICdkFeatureFlags;
  readonly recommendedFeatureFlags?: boolean;
}

export function createCdkConfiguration(options: CdkConfigurationOptions): CdkConfigCommonOptions {
  return {
    featureFlags: resolveFeatureFlags(options),
    context: options.context ?? {},
  };
}

function resolveFeatureFlags(options: CdkConfigurationOptions): ICdkFeatureFlags {
  const base =
    options.recommendedFeatureFlags === false ? CdkFeatureFlags.V2.NONE : CdkFeatureFlags.V2.fromLocalAwsCdkLib();
  if (!options.featureFlags) {
    return base;
  }
  return { flags: { ...base.flags, ...options.featureFlags.flags } };
}

/**
 * Adds the `synth`, `list`, `bootstrap`, `diff`, `deploy` and `destroy` scripts and their `:ci` variants.
 */
export function configureCdkScripts(project: NodeProject): void {
  project.addScripts(CDK_SCRIPTS);
}
