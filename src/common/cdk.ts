import { CdkConfigCommonOptions, CdkFeatureFlags, ICdkFeatureFlags } from 'projen/lib/awscdk';
import { CrossStackReferences } from '../cross-stack-references';

export interface CdkConfigurationOptions {
  readonly crossStackReferences: CrossStackReferences;
  readonly context?: Record<string, unknown>;
  readonly featureFlags?: ICdkFeatureFlags;
  readonly recommendedFeatureFlags?: boolean;
}

export function createCdkConfiguration(options: CdkConfigurationOptions): CdkConfigCommonOptions {
  return {
    featureFlags: resolveFeatureFlags(options),
    context: {
      '@aws-cdk/core:defaultCrossStackReferences': options.crossStackReferences,
      ...(options.context ?? {}),
    },
  };
}

function resolveFeatureFlags(options: CdkConfigurationOptions): ICdkFeatureFlags {
  if (options.featureFlags) {
    return options.featureFlags;
  }
  return options.recommendedFeatureFlags === false ? CdkFeatureFlags.V2.NONE : CdkFeatureFlags.V2.fromLocalAwsCdkLib();
}
