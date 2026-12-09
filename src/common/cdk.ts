import { CdkConfigCommonOptions, CdkFeatureFlags, ICdkFeatureFlags } from 'projen/lib/awscdk';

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
