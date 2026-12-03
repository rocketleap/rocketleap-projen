import { Jest, Transform, TypeScriptModuleResolution } from 'projen/lib/javascript';
import { NodeProject } from 'projen/lib/javascript/node-project';
import { TypeScriptRunner } from 'projen/lib/typescript';

export const COMPILE_TARGET = 'ES2022';

/**
 * Common compiler options shared across all Rocketleap project types.
 */
export const COMMON_COMPILE_CONFIGURATION = {
  alwaysStrict: true,
  declaration: true,
  esModuleInterop: true,
  experimentalDecorators: true,
  inlineSourceMap: true,
  inlineSources: true,
  lib: ['es2022'],
  module: 'NodeNext',
  noEmitOnError: false,
  noFallthroughCasesInSwitch: true,
  noImplicitAny: true,
  noImplicitReturns: true,
  noImplicitThis: true,
  noUnusedLocals: true,
  noUnusedParameters: true,
  resolveJsonModule: true,
  skipLibCheck: true,
  strict: true,
  strictNullChecks: true,
  strictPropertyInitialization: true,
  stripInternal: true,
  target: COMPILE_TARGET,
};

/**
 * Compiler options for CDK application projects: ESM sources run by tsx, type-checked by tsc without emit.
 */
export const CDK_APP_COMPILER_OPTIONS = {
  ...COMMON_COMPILE_CONFIGURATION,
  module: 'ESNext',
  moduleResolution: TypeScriptModuleResolution.BUNDLER,
  noEmit: true,
};

/**
 * Compile configuration for CDK application projects.
 */
export const COMPILE_CONFIGURATION = {
  tsconfig: {
    compilerOptions: {
      ...CDK_APP_COMPILER_OPTIONS,
    },
    include: ['src/**/*.ts', 'bin/**/*.ts'],
    exclude: ['cdk.out', 'node_modules'],
  },
  tsconfigDev: {
    compilerOptions: {
      ...CDK_APP_COMPILER_OPTIONS,
      sourceMap: true,
    },
    include: ['src/**/*.ts', 'bin/**/*.ts', 'test/**/*.ts'],
  },
};

/**
 * Compile configuration for CDK library projects.
 */
export const LIBRARY_COMPILE_CONFIGURATION = {
  tsconfig: {
    compilerOptions: {
      rootDir: 'src',
      outDir: 'dist',
      ...COMMON_COMPILE_CONFIGURATION,
    },
    include: ['src/**/*.ts'],
    exclude: ['cdk.out', 'node_modules'],
  },
  tsconfigDev: {
    compilerOptions: {
      ...COMMON_COMPILE_CONFIGURATION,
      sourceMap: true,
    },
    include: ['src/**/*.ts', 'test/**/*.ts'],
  },
};

/**
 * SWC configuration for fast transpilation in Jest tests, with tsx running `.projenrc.ts`.
 * SWC only transpiles, type checking remains via tsc in the build step.
 * Returns a fresh runner per call because a projen runner attaches to a single project.
 */
export function swcConfiguration() {
  return {
    projenrcTs: true,
    projenrcTsOptions: { runner: TypeScriptRunner.tsx() },
    jestOptions: {
      jestConfig: {
        transform: {
          '^.+\\.[t]sx?$': new Transform('@swc/jest', {
            jsc: { target: COMPILE_TARGET.toLowerCase() },
          }),
        },
      },
    },
  };
}

/**
 * SWC configuration for CDK application projects, running Jest in ESM mode.
 */
export function cdkAppSwcConfiguration() {
  const configuration = swcConfiguration();
  return {
    ...configuration,
    jestOptions: {
      jestConfig: {
        ...configuration.jestOptions.jestConfig,
        extensionsToTreatAsEsm: ['.ts'],
      },
    },
  };
}

/**
 * Configures SWC-related settings that must be applied after project construction.
 */
export function configureSwc(project: NodeProject): void {
  Jest.of(project)!.config.workerIdleMemoryLimit = '512MB';
  project.addDevDeps('@swc/core', '@swc/jest');
}
