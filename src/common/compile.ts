import { NodeProject } from 'projen/lib/javascript/node-project';
import { TypeScriptProject } from 'projen/lib/typescript';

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
 * Compile configuration for CDK application projects.
 */
export const COMPILE_CONFIGURATION = {
  tsconfig: {
    compilerOptions: {
      rootDir: '.',
      outDir: '.',
      ...COMMON_COMPILE_CONFIGURATION,
    },
    include: ['src/**/*.ts', 'bin/**/*.ts'],
    exclude: ['cdk.out', 'node_modules'],
  },
  tsconfigDev: {
    compilerOptions: {
      ...COMMON_COMPILE_CONFIGURATION,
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
    },
    include: ['src/**/*.ts', 'test/**/*.ts'],
  },
};

/**
 * SWC configuration for fast transpilation of the TypeScript projenrc and CDK commands.
 * SWC only transpiles; type checking remains via tsc in the build step.
 */
export const SWC_CONFIGURATION = {
  projenrcTs: true,
  projenrcTsOptions: { swc: true },
};

/**
 * Configures SWC-related settings that must be applied after project construction.
 */
export function configureSwc(project: NodeProject): void {
  project.addDevDeps('@swc/core');
}

/**
 * Adds the `build`, `clean` and `watch` scripts for CDK application projects, which compile in place.
 */
export function configureCompileScripts(project: NodeProject): void {
  project.addScripts({
    build: 'tsc',
    clean: 'find bin src test -type f \\( -name "*.js" -o -name "*.d.ts" \\) -delete',
    watch: 'tsc -w',
  });
}

/**
 * Adds the `build`, `clean` and `build:dev` scripts for CDK library projects, which compile `src/` to `dist/`.
 * `build:dev` compiles against the project's generated dev tsconfig.
 */
export function configureLibraryCompileScripts(project: TypeScriptProject): void {
  project.addScripts({
    'build': 'tsc -p tsconfig.json',
    'clean': 'find src test -type f \\( -name "*.js" -o -name "*.d.ts" \\) -delete',
    'build:dev': `tsc -p ${project.tsconfigDev.fileName}`,
  });
}
