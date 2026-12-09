# Changelog

## 1.27.0:

### Migrate tests from Jest to vitest

Generated projects run their tests on vitest instead of Jest. `jest`, `ts-jest`, `@swc/jest`, `@jest/globals`, `@types/jest` and `jest-mock-extended` are no longer installed, and the `jest` block in `package.json` is replaced by `vitest.config.ts`. Test files that use the Jest globals or the `jest` object no longer compile. Snapshot files keep their content but nested tests get new keys, and CI fails on missing snapshots because vitest does not write them under `CI=true`.

Before:

```ts
import { mock } from 'jest-mock-extended';

const send = jest.fn();
jest.mock('@aws-sdk/client-ssm', () => ({
  ...jest.requireActual('@aws-sdk/client-ssm'),
  SSMClient: jest.fn(() => ({ send })),
}));

describe('handler', () => {
  test('reads the parameter', () => {
    const logger = mock<Logger>();
    expect(handler(logger)).toMatchSnapshot();
  });
});
```

After:

```ts
import { describe, expect, test, vi } from 'vitest';
import { mock } from 'vitest-mock-extended';

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('@aws-sdk/client-ssm', async () => ({
  ...(await vi.importActual('@aws-sdk/client-ssm')),
  SSMClient: vi.fn(function () {
    return { send };
  }),
}));

describe('handler', () => {
  test('reads the parameter', () => {
    const logger = mock<Logger>();
    expect(handler(logger)).toMatchSnapshot();
  });
});
```

`jest.fn`, `jest.spyOn`, `jest.restoreAllMocks` and `jest.useFakeTimers` become `vi.fn`, `vi.spyOn`, `vi.restoreAllMocks` and `vi.useFakeTimers`. `jest.Mock` and `jest.Mocked<T>` become `Mock` and `Mocked<T>` imported from `vitest`. `jest.setTimeout(n)` becomes `vi.setConfig({ testTimeout: n, hookTimeout: n })`. A mock that is called with `new` must be a `function`, not an arrow function, or vitest throws "is not a constructor".

**Customer action:**

- Run `npx projen && yarn install`.
- Add the `vitest` import to every test file and port each `jest.*` call as shown above. Import only the identifiers the file uses: a blanket import makes `no-shadow` fail on local `test` or `it` variables. A file that calls `test(...)` and also declares a local `test` variable must rename the variable.
- Replace `jest.requireMock(...)` with shared mocks created with `vi.hoisted`, as `send` above.
- Convert `require()` of a mocked module to a static `import`. `vi.mock` does not intercept CommonJS `require()`. A test that dynamically imports compiled CommonJS output (for example `await import('dist/index.js')`) does not see its mocks for modules that output `require`s, so such a test can pass without exercising the mock.
- Run `yarn lint --fix-suggestions` two or three times to remove unused imports. `yarn lint` alone does not remove them.
- Remove a `jest-mock-extended` devDependency from `.projenrc.ts`. CDK projects get `vitest-mock-extended` from the template.
- Delete `test-reports/` left over from Jest. It is no longer ignored by `.gitignore`.
- Run `yarn test:update-snapshots` once and commit the snapshot files. Check that the diff only changes the file header, the keys of tests inside `describe` blocks (`describe test 1` becomes `describe > test 1`, a `: hint` becomes ` > hint`) and `toThrowErrorMatchingSnapshot` entries (`"message"` becomes `[Error: message]`).

### Remove Prettier and ESLint overrides from .projenrc.ts

Generated projects format with oxfmt and lint with oxlint instead of Prettier and ESLint. `.prettierrc.json`, `.prettierignore` and `.eslintrc.json` are deleted on the next `npx projen`, and `.oxfmtrc.json` and `.oxlintrc.json` are written instead. The `format`, `format:ci`, `lint` and `lint:ci` scripts keep their names. `RocketleapPlatformMinimalProject` now generates `format` and `format:ci` itself, so overrides that call `prettier` fail because Prettier is no longer installed. Overrides through `project.prettier` or of `.eslintrc.json` silently do nothing.

Before:

```ts
const project = new RocketleapPlatformMinimalProject({
  // ...
});
project.addScripts({
  'format': "prettier --write . '!**/*.{js,d.ts}'",
  'format:ci': "prettier -c . '!**/*.{js,d.ts}'",
});
project.prettier?.ignoreFile?.addPatterns('tsconfig.projen.json');
project.tryFindObjectFile('.eslintrc.json')?.addOverride('parserOptions.projectService.allowDefaultProject', ['*.ts']);
```

After:

```ts
const project = new RocketleapPlatformMinimalProject({
  // ...
});
```

**Customer action:**

- Run `yarn format` and `yarn lint` after `npx projen && yarn install` and commit the result. Expect imports to be sorted, with a blank line between built-in, external and relative imports, and Markdown tables to be aligned.
- `import/no-extraneous-dependencies` is no longer checked. Remove `// eslint-disable-next-line import/no-extraneous-dependencies` comments. Other `eslint-disable` comments keep working.

### Rename the format and lint namespaces

The `format` and `lint` namespaces are removed. `format.PRETTIER_CONFIGURATION`, `lint.ESLINT_CONFIGURATION` and `lint.configureEsLint` are replaced by the `formatting`, `linting` and `testing` namespaces.

Before:

```ts
import { format, lint } from '@rocketleap/rocketleap-projen';

const project = new typescript.TypeScriptProject({
  // ...
  ...lint.ESLINT_CONFIGURATION,
  ...format.PRETTIER_CONFIGURATION,
});
lint.configureEsLint(project.eslint!);
```

After:

```ts
import { formatting, linting, testing } from '@rocketleap/rocketleap-projen';

const project = new typescript.TypeScriptProject({
  // ...
  ...linting.LINTING_CONFIGURATION,
  ...formatting.FORMATTING_CONFIGURATION,
  ...testing.TESTING_CONFIGURATION,
});
testing.configureTesting(project);
linting.configureLinting(project, { tsconfigDevFile: project.tsconfigDev.fileName });
formatting.configureFormatting(project);
```

## 1.26.0:

### Replace crossStackReferences with featureFlags

The `crossStackReferences` option and the `CrossStackReferences` enum are removed from `RocketleapPlatformCdkProject` and `RocketleapWorkloadCdkProject`. `@aws-cdk/core:defaultCrossStackReferences` is now handled like every other CDK feature flag: the recommended value `weak` unless `recommendedFeatureFlags: false`, then `featureFlags`, then `context`. A `.projenrc.ts` that sets `crossStackReferences` no longer compiles. A project that never set the option moves from `both` to `weak` after `npx projen`. A project with `recommendedFeatureFlags: false` no longer gets the key in `cdk.json`, which CDK treats as `strong`.

Before:

```ts
import { CrossStackReferences, RocketleapPlatformCdkProject } from '@rocketleap/rocketleap-projen';

const project = new RocketleapPlatformCdkProject({
  // ...
  crossStackReferences: CrossStackReferences.STRONG,
});
```

After:

```ts
import { RocketleapPlatformCdkProject } from '@rocketleap/rocketleap-projen';

const project = new RocketleapPlatformCdkProject({
  // ...
  featureFlags: {
    flags: { '@aws-cdk/core:defaultCrossStackReferences': 'strong' },
  },
});
```

Projects that never set `crossStackReferences` ran on the old default `both`. Pin it to keep the deployed behaviour.

Before:

```ts
const project = new RocketleapWorkloadCdkProject({
  // ...
});
```

After:

```ts
const project = new RocketleapWorkloadCdkProject({
  // ...
  featureFlags: {
    flags: { '@aws-cdk/core:defaultCrossStackReferences': 'both' },
  },
});
```

**Customer action:**

- Run `npx projen` and check that `@aws-cdk/core:defaultCrossStackReferences` in `cdk.json` has the same value as before the upgrade.
- Optional, to adopt the recommended `weak`: on a deployed app pinned to `strong`, first set `both` and deploy every stack, then remove the pin (or set `weak`) and deploy again. Never go from `strong` straight to `weak`, the producer stack drops an export that a consumer stack still imports and the deploy fails. Run `cdk diff` before each deploy.

## 1.21.0:

### Mark production stages with promotion: true

The promotion pull request is now the default pipeline. Pushes to the source branch (`main` by default) deploy the stages without `promotion`, then a promotion pull request onto the target branch (`production` by default) carries the production `cdk diff`, and merging it deploys the stages marked `promotion: true` in their listed order. A pipeline without any `promotion: true` stage fails `npx projen` with a migration message. Repos that want to keep the single-branch pipeline set `promotionStrategy: PromotionStrategy.DIRECT`.

Before:

```ts
pipeline: {
  stages: [
    { environment: 'dev' },
    { environment: 'staging' },
    { environment: 'prodeu' },
    { environment: 'produs' },
  ],
},
```

After:

```ts
pipeline: {
  stages: [
    { environment: 'dev' },
    { environment: 'staging' },
    { environment: 'prodeu', promotion: true },
    { environment: 'produs', promotion: true },
  ],
},
```

Repos whose branches are `dev` and `main` instead of `main` and `production` add `promotion` with the branch names. `pipeline.promotion` is optional and only holds `sourceBranch` (default `main`) and `targetBranch` (default `production`).

```ts
pipeline: {
  stages: [
    { environment: 'dev' },
    { environment: 'prod', promotion: true },
  ],
  promotion: { sourceBranch: 'dev', targetBranch: 'main' },
},
```

Single-stage repos, or repos that keep the single-branch pipeline, add `promotionStrategy` instead of marking a stage with `promotion: true`. Import `PromotionStrategy` from `@rocketleap/rocketleap-projen`. Its GitHub Environment gates only block on GitHub Enterprise; on Free and Team plans production deploys unreviewed.

```ts
pipeline: {
  stages: [{ environment: 'iam' }],
  promotionStrategy: PromotionStrategy.DIRECT,
},
```

**Customer action:**

- Create `production` from `main` if it does not exist. `main` stays the default branch of the repository.
- Require a review on `production` so the promotion pull request is a real gate.
- Run `npx projen` and commit the new `pr-main.yml`, `push-main.yml`, `pr-production.yml`, `push-production.yml` and `action-promote-pr.yml` workflows.

## 1.3.0:

### Require pipeline on PlatformCdkProject and WorkloadCdkProject

`rocketleap-projen` generates the CDK pipeline GitHub Actions workflows. The `pipeline` field is required so it knows which stages the pipeline targets.

Before:

```ts
const project = new PlatformCdkProject({
  company: 'rocketleap',
  project: 'iam-cdk',
});
```

After:

```ts
const project = new PlatformCdkProject({
  company: 'rocketleap',
  project: 'iam-cdk',
  pipeline: {
    stages: [{ environment: 'iam' }],
  },
});
```

**Customer action:**

- Run `npx projen`, then delete the hand-maintained copies of `action-*.yml`, `pr-main.yml` and `push-main.yml` under `.github/workflows/` so projen owns them going forward.
