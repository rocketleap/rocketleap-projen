import { NodeProject } from 'projen/lib/javascript/node-project';
import { TypeScriptProject } from 'projen/lib/typescript';

/**
 * Common npm scripts shared across all Rocketleap project types.
 */
const COMMON_SCRIPTS = {
  'format': "prettier --write . '!**/*.{js,d.ts}'",
  'format:ci': "prettier -c . '!**/*.{js,d.ts}'",
  'lint': 'eslint --fix .',
  'lint:ci': 'eslint --max-warnings=0 .',
  'test': 'jest',
  'test:ci': 'jest --ci',
  'test:update-snapshots': 'jest --updateSnapshot',
};

// The CDK app runs through ts-node, which emits no JS, but CustomResourceProvider codeDirectory handlers need the emitted index.js.
function compileThen(command: string): string {
  return `tsc && ${command}`;
}

/**
 * npm scripts for CDK application projects.
 */
export const CDK_SCRIPTS = {
  ...COMMON_SCRIPTS,
  'build': 'tsc',
  'clean': 'find bin src test -type f \\( -name "*.js" -o -name "*.d.ts" \\) -delete',
  'watch': 'tsc -w',
  'synth': compileThen('cdk synth --output cdk.out/$0/ --app "yarn ts-node --swc --prefer-ts-exts bin/$0.ts";'),
  'list': compileThen('cdk list --output cdk.out/$0/ --app "yarn ts-node --swc --prefer-ts-exts bin/$0.ts";'),
  'bootstrap': compileThen('cdk bootstrap --output cdk.out/$0/ --app "yarn ts-node --swc --prefer-ts-exts bin/$0.ts";'),
  'diff': compileThen('cdk diff --output cdk.out/$0/ -e --app "yarn ts-node --swc --prefer-ts-exts bin/$0.ts" ${1:-};'),
  'diff:ci': compileThen('cdk diff --ci --app "yarn ts-node --swc --prefer-ts-exts $0";'),
  'synth:ci': compileThen('cdk synth --ci --app "yarn ts-node --swc --prefer-ts-exts $0" --quiet;'),
  'deploy': compileThen(
    'cdk deploy --concurrency 10 --require-approval never --output cdk.out/$0/ -e --app "yarn ts-node --swc --prefer-ts-exts bin/$0.ts" ${1:---all};',
  ),
  'deploy:ci': 'cdk deploy --concurrency 10 --ci --all --require-approval never --app "$0";',
  'destroy': compileThen(
    'cdk destroy --output cdk.out/$0/ -e --app "yarn ts-node --swc --prefer-ts-exts bin/$0.ts" ${1:---all};',
  ),
  'destroy:ci': compileThen(
    'cdk destroy --ci -f --all --output cdk.out/$0/ --app  "yarn  ts-node --swc --prefer-ts-exts $0";',
  ),
};

/**
 * npm scripts for CDK library projects.
 */
export const LIBRARY_SCRIPTS = {
  ...COMMON_SCRIPTS,
  build: 'tsc -p tsconfig.json',
  clean: 'find src test -type f \\( -name "*.js" -o -name "*.d.ts" \\) -delete',
};

export function configurePackageJson(
  project: NodeProject,
  scripts: {
    [name: string]: string;
  },
): void {
  project.addScripts(scripts);
  project.package.addDevDeps(...['eslint@^8', 'eslint-plugin-jest@^28.x.x']);
}

/**
 * Adds the `build:dev` script, compiling against the project's generated dev tsconfig.
 */
export function configureLibraryDevBuild(project: TypeScriptProject): void {
  project.addScripts({ 'build:dev': `tsc -p ${project.tsconfigDev.fileName}` });
}
