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
   * The Rocketleap default hooks to render, in order, on the `pre-commit` stage.
   */
  readonly hooks: PreCommitHook[];

  /**
   * Additional hooks, rendered after the default hooks, each with `stages: [commit-msg]`.
   *
   * When set, the file also sets `default_install_hook_types` and `default_stages`, so the
   * default hooks stay on `pre-commit` and `pre-commit install` installs both hook types.
   *
   * @default - no additional hooks
   */
  readonly additionalHooks?: PreCommitHook[];
}

const ADDITIONAL_HOOK_STAGES = ['commit-msg'];

/**
 * The `.pre-commit-config.yaml` file of a project, rendered as a single local
 * repository with `language: system` hooks.
 */
export class PreCommitConfig extends FileBase {
  private readonly ids = new Set<string>();
  private readonly hooks: PreCommitHook[] = [];
  private readonly additionalHooks: PreCommitHook[] = [];

  /**
   * Creates the `.pre-commit-config.yaml` file.
   *
   * @param project The project to add the file to
   * @param options The hooks to render
   * @throws if two hooks share an id
   */
  constructor(project: Project, options: PreCommitConfigOptions) {
    super(project, '.pre-commit-config.yaml', { marker: false });
    for (const hook of options.hooks) {
      this.addUniqueHook(this.hooks, hook);
    }
    for (const hook of options.additionalHooks ?? []) {
      this.addUniqueHook(this.additionalHooks, hook);
    }
  }

  private addUniqueHook(target: PreCommitHook[], hook: PreCommitHook): void {
    if (this.ids.has(hook.id)) {
      throw new Error(`Duplicate pre-commit hook id: ${hook.id}`);
    }
    this.ids.add(hook.id);
    target.push(hook);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected synthesizeContent(_: IResolver): string | undefined {
    const header =
      this.additionalHooks.length > 0
        ? `default_install_hook_types: ${flowList(['pre-commit', ...ADDITIONAL_HOOK_STAGES])}\ndefault_stages: [pre-commit]\n`
        : '';

    const hooksYaml = [
      ...this.hooks.map((hook) => renderHook(hook)),
      ...this.additionalHooks.map((hook) => renderHook(hook, ADDITIONAL_HOOK_STAGES)),
    ].join('\n');

    return `${header}repos:
  - repo: local
    hooks:
${hooksYaml}
`;
  }
}

function renderHook(hook: PreCommitHook, stages?: string[]): string {
  const lines = [
    `      - id: ${hook.id}`,
    `        name: ${hook.name}`,
    `        entry: ${hook.entry}`,
    `        language: system`,
  ];
  if (hook.passFilenames === false) {
    lines.push('        pass_filenames: false');
  }
  if (stages) {
    lines.push(`        stages: ${flowList(stages)}`);
  }
  return lines.join('\n');
}

function flowList(values: string[]): string {
  return `[${values.join(', ')}]`;
}
