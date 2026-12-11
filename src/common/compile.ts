import { TypeScriptModuleResolution } from 'projen/lib/javascript';
import { NodeProject } from 'projen/lib/javascript/node-project';
import { TypeScriptProject, TypeScriptRunner } from 'projen/lib/typescript';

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
  isolatedModules: true,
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
 * Runs `.projenrc.ts` with tsx.
 * Returns a fresh runner per call because a projen runner attaches to a single project.
 */
export function projenrcConfiguration() {
  return {
    projenrcTs: true,
    projenrcTsOptions: { runner: TypeScriptRunner.tsx() },
  };
}

/**
 * Adds the `build`, `clean` and `watch` scripts for CDK application projects, which type-check without emitting.
 * `clean` removes `.js` and `.d.ts` files left behind by a template version that compiled in place.
 */
export function configureCompile(project: NodeProject): void {
  project.addScripts({
    build: 'tsc --noEmit',
    clean: 'find bin src test -type f \\( -name "*.js" -o -name "*.d.ts" \\) -delete',
    watch: 'tsc --noEmit -w',
  });
}

/**
 * Adds the `build`, `clean` and `build:dev` scripts for CDK library projects, which compile `src/` to `dist/`.
 * `build:dev` compiles against the project's generated dev tsconfig.
 */
export function configureLibraryCompile(project: TypeScriptProject): void {
  project.addScripts({
    'build': 'tsc -p tsconfig.json',
    'clean': 'find src test -type f \\( -name "*.js" -o -name "*.d.ts" \\) -delete',
    'build:dev': `tsc -p ${project.tsconfigDev.fileName}`,
  });
}
