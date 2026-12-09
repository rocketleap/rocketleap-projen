import { FileBase, IResolver, Project } from 'projen';

/**
 * Configuration for a pre-commit hook
 */
export interface PreCommitHook {
  /**
   * The hook identifier
   */
  readonly id: string;

  /**
   * The display name for the hook
   */
  readonly name: string;

  /**
   * The command to execute
   */
  readonly entry: string;

  /**
   * Whether to pass filenames to the hook
   * @default true
   */
  readonly passFilenames?: boolean;

  /**
   * The git hook stages this hook runs in, rendered as the hook's `stages` key.
   *
   * Use this for hooks that must run outside the default stages, for example
   * `['commit-msg']` for a commit message linter.
   *
   * @default - the hook runs in the top-level `default_stages`, or in every
   * stage it is installed for when those are not set
   */
  readonly stages?: string[];
}

/**
 * Pre-commit hooks for CDK projects
 */
export const CDK_PRE_COMMIT_HOOKS: PreCommitHook[] = [
  { id: 'yarn-clean', name: 'Clean', entry: 'sh -c "CI=true yarn clean"', passFilenames: false },
  { id: 'yarn-package', name: 'Packages', entry: 'sh -c "CI=true yarn"', passFilenames: false },
  {
    id: 'projen',
    name: 'projen',
    entry: 'sh -c "npx projen && git diff --exit-code"',
    passFilenames: false,
  },
  {
    id: 'yarn-format',
    name: 'Format',
    entry: 'sh -c "CI=true yarn format:ci"',
    passFilenames: false,
  },
  { id: 'yarn-lint', name: 'Lint', entry: 'sh -c "CI=true yarn lint:ci"', passFilenames: false },
  { id: 'yarn-build', name: 'Build', entry: 'sh -c "CI=true yarn build"', passFilenames: false },
  { id: 'yarn-test', name: 'Tests', entry: 'sh -c "CI=true yarn test:ci"', passFilenames: false },
];

/**
 * Pre-commit hooks for JSII library projects
 */
export const JSII_PRE_COMMIT_HOOKS: PreCommitHook[] = [
  {
    id: 'release',
    name: 'Release',
    entry: 'sh -c "npx projen release"',
    passFilenames: false,
  },
];

/**
 * Options for `PreCommitConfig`.
 */
export interface PreCommitConfigOptions {
  /**
   * The local hooks to render, in order. Hook ids must be unique.
   */
  readonly hooks: PreCommitHook[];
}

/**
 * The `.pre-commit-config.yaml` file of a project, rendered as a single local
 * repository with `language: system` hooks.
 *
 * Every Rocketleap project creates one. Use `PreCommitConfig.of(project)` to
 * find it and add project-specific hooks.
 */
export class PreCommitConfig extends FileBase {
  /**
   * Returns the `PreCommitConfig` component of a project.
   *
   * @param project The project to search
   * @returns the component, or `undefined` when the project has none
   */
  public static of(project: Project): PreCommitConfig | undefined {
    return project.components.find((c): c is PreCommitConfig => c instanceof PreCommitConfig);
  }

  private readonly hooks: PreCommitHook[] = [];
  private readonly defaultInstallHookTypes: string[] = [];
  private readonly defaultStages: string[] = [];

  /**
   * Creates the `.pre-commit-config.yaml` file.
   *
   * @param project The project to add the file to
   * @param options The hooks to render
   */
  constructor(project: Project, options: PreCommitConfigOptions) {
    super(project, '.pre-commit-config.yaml', { marker: false });
    for (const hook of options.hooks) {
      this.addHook(hook);
    }
  }

  /**
   * Appends a hook after the existing hooks.
   *
   * @param hook The hook to add
   * @throws if a hook with the same id already exists
   */
  public addHook(hook: PreCommitHook): void {
    if (this.hooks.some((existing) => existing.id === hook.id)) {
      throw new Error(`Duplicate pre-commit hook id: ${hook.id}`);
    }
    this.hooks.push(hook);
  }

  /**
   * Adds git hook types that `pre-commit install` installs by default,
   * rendered as the top-level `default_install_hook_types` key.
   *
   * Pre-commit only installs the `pre-commit` hook type when this key is
   * absent, so include `pre-commit` alongside types such as `commit-msg`.
   * Types that are already present are ignored.
   *
   * @param types The git hook types, for example `pre-commit` or `commit-msg`
   */
  public addDefaultInstallHookTypes(...types: string[]): void {
    addUnique(this.defaultInstallHookTypes, types);
  }

  /**
   * Adds stages that hooks without their own `stages` run in, rendered as the
   * top-level `default_stages` key.
   *
   * Stages that are already present are ignored.
   *
   * @param stages The stages, for example `pre-commit` or `pre-push`
   */
  public addDefaultStages(...stages: string[]): void {
    addUnique(this.defaultStages, stages);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected synthesizeContent(_: IResolver): string | undefined {
    const header: string[] = [];
    if (this.defaultInstallHookTypes.length > 0) {
      header.push(`default_install_hook_types: ${flowList(this.defaultInstallHookTypes)}`);
    }
    if (this.defaultStages.length > 0) {
      header.push(`default_stages: ${flowList(this.defaultStages)}`);
    }

    const hooksYaml = this.hooks
      .map((hook) => {
        const lines = [
          `      - id: ${hook.id}`,
          `        name: ${hook.name}`,
          `        entry: ${hook.entry}`,
          `        language: system`,
        ];
        if (hook.passFilenames === false) {
          lines.push('        pass_filenames: false');
        }
        if (hook.stages && hook.stages.length > 0) {
          lines.push(`        stages: ${flowList(hook.stages)}`);
        }
        return lines.join('\n');
      })
      .join('\n');

    return `${header.map((line) => `${line}\n`).join('')}repos:
  - repo: local
    hooks:
${hooksYaml}
`;
  }
}

function addUnique(target: string[], values: string[]): void {
  for (const value of values) {
    if (!target.includes(value)) {
      target.push(value);
    }
  }
}

function flowList(values: string[]): string {
  return `[${values.join(', ')}]`;
}
