import { javascript, typescript } from 'projen';

import { configureFormatting, FORMATTING_CONFIGURATION } from './common/formatting';
import { gitIgnore } from './common/git';
import { addGitHubSettings, GitHubSettingsOptions } from './common/github-settings';
import { addMinimalCiStubs } from './common/minimal-ci-stubs';
import { TESTING_CONFIGURATION } from './common/testing';
import { createYarnConfiguration } from './common/yarn';
import { addRocketleapLicense } from './license';

/**
 * Options for {@link RocketleapPlatformMinimalProject}.
 *
 * Extends projen's `NodeProjectOptions` with the rocketleap `company` and
 * `project` slugs used to build the package name (`@<company>/<project>`).
 */
export interface RocketleapPlatformMinimalProjectOptions extends javascript.NodeProjectOptions {
  /**
   * The owning company slug — used as the npm scope (e.g. `rocketleap`).
   */
  readonly company: string;

  /**
   * The project slug — used as the package name suffix (e.g. `aws-nuke-templates`).
   */
  readonly project: string;

  /**
   * Settings written to `.github/settings.yml` for the Settings GitHub App (https://github.com/apps/settings),
   * replacing the Rocketleap settings.
   *
   * The file is always generated. Without this option it holds the Rocketleap settings
   * (`ROCKETLEAP_GITHUB_SETTINGS`: branch deleted on merge, auto-merge, default branch `main`, the squash-only
   * `Main` ruleset, and the `Production` ruleset that only allows merge commits, both requiring one approving
   * review and the `Build` check). When set, it replaces them entirely; spread `ROCKETLEAP_GITHUB_SETTINGS`
   * to keep parts of them. The file has no effect until the Settings app is installed on the repository;
   * once installed, the app applies it on every push to the default branch and deletes rulesets that are
   * not listed.
   *
   * @default - the Rocketleap settings
   */
  readonly githubSettingsOptions?: GitHubSettingsOptions;
}

/**
 * A minimal projen base for rocketleap repos that are NOT CDK projects.
 *
 * Use this for repos whose source is essentially hand-maintained (docs,
 * sample monorepos, template directories, …) but still need to participate
 * in the platform's release flow (version-bump, release, tag-release
 * workflows; dependabot config; the customer release CLI).
 *
 * Carries the bare minimum projen wires the release workflows expect:
 *
 *  - A real npm-style `package.json` with a `version` field — the
 *    version-bump workflow reads/writes it.
 *  - A `main` default release branch.
 *  - Yarn 4 (Berry) configured against the rocketleap registry.
 *  - The rocketleap git defaults (line endings, attributes).
 *  - The rocketleap formatting defaults.
 *  - A `.projenrc.ts` (TypeScript projenrc) backed by a minimal
 *    `tsconfig.projen.json` for compilation — does not promote the
 *    whole project to TypeScript.
 *  - GitHub Mergify and the projen-default workflows disabled — the
 *    rocketleap release workflows live in the internal subclass.
 *  - The `Push: Main Branch` and `Action: Build` stub workflows (see
 *    {@link addMinimalCiStubs}).
 *
 * Deliberately does NOT bring CDK config, linting, testing, project-wide
 * TypeScript compilation, or sample `src/` / `test/` scaffolding. Repos
 * that need those should use one of the CDK project types instead.
 */
export class RocketleapPlatformMinimalProject extends javascript.NodeProject {
  protected readonly company: string;
  protected readonly projectName: string;

  constructor(options: RocketleapPlatformMinimalProjectOptions) {
    const company = options.company;
    const project = options.project;

    super({
      ...options,
      name: `@${company}/${project}`,
      packageName: `@${company}/${project}`,

      defaultReleaseBranch: 'main',
      githubOptions: {
        mergify: false,
        workflows: false,
      },
      pullRequestTemplate: false,
      projenrcJs: false,

      licensed: false,
      autoDetectBin: false,

      ...createYarnConfiguration(company),
      ...FORMATTING_CONFIGURATION,
      ...TESTING_CONFIGURATION,
      gitignore: gitIgnore(options.gitignore),
    });

    this.company = company;
    this.projectName = project;

    // Enable TypeScript projenrc without making the whole project a
    // TypeScriptProject (which would drag in jest, eslint, sample src/test
    // and a top-level tsconfig that consumers don't need).
    //
    // With `projenrcJs: false` above, NodeProject does NOT instantiate
    // `Projenrc.js` and does NOT append the broken `node .projenrc.js` step
    // to the default task. `ProjenrcTs` here is the sole contributor to the
    // default task and emits the correct `ts-node` step.
    new typescript.ProjenrcTs(this);

    // Pin ts-node/typescript/@types/node — without version constraints,
    // projen writes `"*"` in package.json and yarn resolves to whatever
    // is `latest`. That currently pulls TypeScript 7.x, which projen's
    // typescript overlay can't patch (`ENOENT: /node_modules/typescript
    // /lib/_tsc.js`), and it also pulls ts-node@latest which is
    // incompatible with Node 24 (`TypeError: Cannot read properties of
    // undefined (reading 'fileExists')`). The pinned versions below are
    // the last known-good combo.
    this.addDevDeps('ts-node@~10.9', 'typescript@~5.6', '@types/node@~22');

    configureFormatting(this);
    addRocketleapLicense(this);
    addGitHubSettings(this, options.githubSettingsOptions);
    addMinimalCiStubs(this);
  }
}
