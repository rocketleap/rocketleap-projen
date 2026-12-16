import { Project, Testing } from 'projen';
import { describe, expect, test } from 'vitest';

import {
  addGitHubSettings,
  GitHubSettingsOptions,
  RocketleapLibraryCdkProject,
  RocketleapPlatformCdkProject,
  RocketleapPlatformMinimalProject,
  RocketleapRulesets,
  RocketleapWorkloadCdkProject,
  PromotionStrategy,
  ROCKETLEAP_GITHUB_SETTINGS,
  ROCKETLEAP_REPOSITORY_SETTINGS,
} from '../src';

const SETTINGS = '.github/settings.yml';

interface SettingsOptions {
  readonly githubSettingsOptions?: GitHubSettingsOptions;
}

const projectTypes: Array<[string, (options: SettingsOptions) => Project, string[]]> = [
  [
    'Platform',
    (options) =>
      new RocketleapPlatformCdkProject({
        company: 'test',
        project: 'test-cdk',
        pipeline: { stages: [{ environment: 'test' }, { environment: 'prod', promotion: true }] },
        ...options,
      }),
    ['Main', 'Production'],
  ],
  [
    'Workload',
    (options) =>
      new RocketleapWorkloadCdkProject({
        company: 'test',
        project: 'test-cdk',
        pipeline: { stages: [{ environment: 'test' }, { environment: 'prod', promotion: true }] },
        ...options,
      }),
    ['Main', 'Production'],
  ],
  [
    'Library',
    (options) => new RocketleapLibraryCdkProject({ company: 'test', project: 'test-cdk', ...options }),
    ['Main', 'Production'],
  ],
  [
    'Minimal',
    (options) =>
      new RocketleapPlatformMinimalProject({
        name: '@test/test-minimal',
        company: 'test',
        project: 'test-minimal',
        defaultReleaseBranch: 'main',
        ...options,
      }),
    ['Main', 'Production'],
  ],
];

function settingsOf(options?: GitHubSettingsOptions): string {
  const project = new Project({ name: 'test' });
  addGitHubSettings(project, options);
  return Testing.synth(project)[SETTINGS];
}

function rulesetNames(raw: string): string[] {
  const section = raw.split('\nrulesets:\n')[1] ?? '';
  return [...section.matchAll(/^ {2}- name: (.+)$/gm)].map((m) => m[1]);
}

function rulesetBlock(raw: string, name: string): string {
  const section = raw.split('\nrulesets:\n')[1] ?? '';
  const blocks = section.split(/^(?= {2}- name: )/m);
  const block = blocks.find((b) => b.startsWith(`  - name: ${name}\n`));
  if (!block) throw new Error(`ruleset ${name} not found`);
  return block;
}

const SECTION_KEYS = ['labels', 'milestones', 'collaborators', 'teams', 'environments'];

describe.each(projectTypes)('%s project', (_name, factory, defaultRulesets) => {
  test('emits the Rocketleap settings by default', () => {
    const snapshot = Testing.synth(factory({}));
    const raw = snapshot[SETTINGS];
    expect(raw).toBeDefined();
    expect(raw).toContain('default_branch: main');
    expect(rulesetNames(raw)).toEqual(defaultRulesets);
    expect(snapshot['.gitattributes']).toMatch(/^\/\.github\/settings\.yml.*linguist-generated/m);
    expect(raw).toMatchSnapshot();
  });

  test('githubSettingsOptions replaces the Rocketleap settings', () => {
    const raw = Testing.synth(factory({ githubSettingsOptions: { repository: { hasIssues: true } } }))[SETTINGS];
    expect(raw).toMatch(/\nrepository:\n {2}has_issues: true\n$/);
    expect(raw).not.toContain('allow_squash_merge');
    expect(raw).not.toMatch(/^rulesets:/m);
  });

  test('every ruleset requires one approving review', () => {
    const raw = Testing.synth(factory({}))[SETTINGS];
    for (const name of defaultRulesets) {
      expect(rulesetBlock(raw, name)).toContain('required_approving_review_count: 1\n');
    }
  });
});

describe('CDK project Production ruleset', () => {
  const stages = [
    { environment: 'test' },
    { environment: 'prodeu', promotion: true },
    { environment: 'produs', workload: 'api', promotion: true },
    { environment: 'dr', promotion: true, diff: false },
  ];

  function platformSettings(options: Partial<ConstructorParameters<typeof RocketleapPlatformCdkProject>[0]>): string {
    return Testing.synth(
      new RocketleapPlatformCdkProject({ company: 'test', project: 'test-cdk', pipeline: { stages }, ...options }),
    )[SETTINGS];
  }

  function requiredChecks(block: string): string[] {
    return [...block.matchAll(/- context: (.+)$/gm)].map((m) => m[1]);
  }

  test('requires Build and the diff of every promoted stage with diff enabled, merge commits only', () => {
    const raw = platformSettings({});
    expect(rulesetNames(raw)).toEqual(['Main', 'Production']);
    expect(raw).toContain('  allow_merge_commit: true\n');
    expect(rulesetBlock(raw, 'Main')).toMatch(/allowed_merge_methods:\n\s*- squash\n/);
    expect(requiredChecks(rulesetBlock(raw, 'Main'))).toEqual([
      'Build / build',
      'Diff test / diff',
      'Diff prodeu / diff',
      'Diff produs (api) / diff',
    ]);
    const production = rulesetBlock(raw, 'Production');
    expect(production).toMatch(/allowed_merge_methods:\n\s*- merge\n/);
    expect(requiredChecks(production)).toEqual(['Build / build', 'Diff prodeu / diff', 'Diff produs (api) / diff']);
  });

  test('required checks match the job names of pr-production.yml', () => {
    const snapshot = Testing.synth(
      new RocketleapPlatformCdkProject({ company: 'test', project: 'test-cdk', pipeline: { stages } }),
    );
    const workflow = snapshot['.github/workflows/pr-production.yml'];
    for (const check of requiredChecks(rulesetBlock(snapshot[SETTINGS], 'Production'))) {
      expect(workflow).toContain(`name: ${check.replace(/ \/ (build|diff)$/, '')}\n`);
    }
  });

  test('Main required checks match the job names of pr-main.yml', () => {
    const snapshot = Testing.synth(
      new RocketleapPlatformCdkProject({ company: 'test', project: 'test-cdk', pipeline: { stages } }),
    );
    const workflow = snapshot['.github/workflows/pr-main.yml'];
    for (const check of requiredChecks(rulesetBlock(snapshot[SETTINGS], 'Main'))) {
      expect(workflow).toContain(`name: ${check.replace(/ \/ (build|diff)$/, '')}\n`);
    }
  });

  test('PromotionStrategy.DIRECT still writes the Production ruleset, requiring Build only', () => {
    const raw = platformSettings({
      pipeline: { stages: [{ environment: 'test' }], promotionStrategy: PromotionStrategy.DIRECT },
    });
    expect(rulesetNames(raw)).toEqual(['Main', 'Production']);
    expect(requiredChecks(rulesetBlock(raw, 'Main'))).toEqual(['Build / build', 'Diff test / diff']);
    expect(requiredChecks(rulesetBlock(raw, 'Production'))).toEqual(['Build / build']);
    for (const name of ['Main', 'Production']) {
      expect(rulesetBlock(raw, name)).toContain('required_approving_review_count: 1\n');
    }
  });

  test('githubSettingsOptions wins over the default', () => {
    const raw = platformSettings({ githubSettingsOptions: { rulesets: [RocketleapRulesets.main()] } });
    expect(rulesetNames(raw)).toEqual(['Main']);
  });
});

describe('addGitHubSettings defaults', () => {
  const raw = settingsOf();

  test('writes the Rocketleap repository settings with default_branch main', () => {
    for (const line of [
      'allow_squash_merge: true',
      'allow_merge_commit: true',
      'allow_rebase_merge: false',
      'squash_merge_commit_title: COMMIT_OR_PR_TITLE',
      'squash_merge_commit_message: COMMIT_MESSAGES',
      'delete_branch_on_merge: true',
      'allow_auto_merge: true',
      'allow_update_branch: true',
      'has_issues: false',
      'has_projects: false',
      'has_wiki: false',
      'default_branch: main',
    ]) {
      expect(raw).toContain(`  ${line}\n`);
    }
  });

  test('writes the Main and Production rulesets, without Copilot review', () => {
    expect(rulesetNames(raw)).toEqual(['Main', 'Production']);
    expect(rulesetBlock(raw, 'Production')).toContain('- refs/heads/production');
    expect(rulesetBlock(raw, 'Production')).not.toContain('copilot_code_review');
    const main = rulesetBlock(raw, 'Main');
    expect(main).toContain('- refs/heads/main');
    expect(main).toContain('- context: Build / build');
    expect(main).toContain('integration_id: 15368');
    expect(main).not.toContain('copilot_code_review');
  });

  test('writes none of the additional sections', () => {
    for (const key of SECTION_KEYS) {
      expect(raw).not.toMatch(new RegExp(`^${key}:`, 'm'));
    }
  });

  test('ROCKETLEAP_GITHUB_SETTINGS produces the same file as no options', () => {
    expect(settingsOf(ROCKETLEAP_GITHUB_SETTINGS)).toEqual(raw);
  });

  test('matches snapshot', () => {
    expect(raw).toMatchSnapshot();
  });
});

describe('addGitHubSettings replacement', () => {
  test('options replace the Rocketleap settings entirely', () => {
    const raw = settingsOf({ repository: { hasIssues: true } });
    expect(raw).toContain('repository:\n  has_issues: true\n');
    expect(raw).not.toContain('allow_squash_merge');
    expect(raw).not.toMatch(/^rulesets:/m);
  });

  test('spreading ROCKETLEAP_GITHUB_SETTINGS keeps the Rocketleap settings that are not replaced', () => {
    const raw = settingsOf({
      ...ROCKETLEAP_GITHUB_SETTINGS,
      repository: { ...ROCKETLEAP_REPOSITORY_SETTINGS, hasIssues: true },
    });
    expect(raw).toEqual(settingsOf().replace('has_issues: false', 'has_issues: true'));
  });

  test('empty options write an empty file', () => {
    expect(settingsOf({})).not.toMatch(/^(repository|rulesets):/m);
  });
});

describe('addGitHubSettings repository', () => {
  test('topics are joined into a comma-separated string', () => {
    expect(settingsOf({ repository: { topics: ['aws', 'cdk', 'platform'] } })).toContain('topics: aws, cdk, platform');
  });

  test('empty topics are left out', () => {
    expect(settingsOf({ repository: { topics: [] } })).not.toContain('topics');
  });

  test('vulnerability alerts and automated security fixes are written', () => {
    const raw = settingsOf({ repository: { enableVulnerabilityAlerts: true, enableAutomatedSecurityFixes: true } });
    expect(raw).toContain('enable_vulnerability_alerts: true');
    expect(raw).toContain('enable_automated_security_fixes: true');
  });
});

describe('addGitHubSettings rulesets', () => {
  test('empty requiredStatusChecks omits the required_status_checks rule', () => {
    const main = rulesetBlock(
      settingsOf({ rulesets: [RocketleapRulesets.main({ requiredStatusChecks: [] })] }),
      'Main',
    );
    expect(main).toContain('type: pull_request');
    expect(main).not.toContain('required_status_checks');
  });

  test('rulesets composes Development and Main, Copilot review only on Development', () => {
    const raw = settingsOf({ rulesets: [RocketleapRulesets.development(), RocketleapRulesets.main()] });
    expect(rulesetNames(raw)).toEqual(['Development', 'Main']);
    const development = rulesetBlock(raw, 'Development');
    expect(development).toContain('- ~DEFAULT_BRANCH');
    expect(development).toContain('type: copilot_code_review');
    expect(rulesetBlock(raw, 'Main')).not.toContain('copilot_code_review');
  });

  test('empty rulesets omits the rulesets key', () => {
    expect(settingsOf({ rulesets: [] })).not.toMatch(/^rulesets:/m);
  });

  test('custom rulesets are written in order', () => {
    const raw = settingsOf({
      rulesets: [
        RocketleapRulesets.main(),
        RocketleapRulesets.main({ name: 'Release', refs: ['refs/heads/release/*'] }),
      ],
    });
    expect(rulesetNames(raw)).toEqual(['Main', 'Release']);
    expect(rulesetBlock(raw, 'Release')).toContain('- refs/heads/release/*');
  });

  test('duplicate ruleset names throw and name the duplicate', () => {
    expect(() => settingsOf({ rulesets: [RocketleapRulesets.main(), RocketleapRulesets.main()] })).toThrow(
      /Duplicate GitHub ruleset name 'Main'/,
    );
  });

  test('bypass actors are written as bypass_actors', () => {
    const raw = settingsOf({
      rulesets: [
        RocketleapRulesets.main({ bypassActors: [{ actorId: 12345, actorType: 'Integration', bypassMode: 'always' }] }),
      ],
    });
    expect(raw).toContain(
      '    bypass_actors:\n      - actor_id: 12345\n        actor_type: Integration\n        bypass_mode: always\n',
    );
  });

  test('rule parameters are written verbatim', () => {
    const raw = settingsOf({
      rulesets: [
        {
          name: 'Tags',
          target: 'tag',
          enforcement: 'active',
          rules: [
            { type: 'creation' },
            { type: 'commit_message_pattern', parameters: { operator: 'starts_with', pattern: 'feat', negate: false } },
          ],
        },
      ],
    });
    expect(raw).toContain('      - type: creation\n');
    expect(raw).toContain(
      '      - type: commit_message_pattern\n        parameters:\n          operator: starts_with\n          pattern: feat\n          negate: false\n',
    );
  });

  test('rule parameters together with a typed block throw', () => {
    expect(() =>
      settingsOf({
        rulesets: [
          {
            name: 'Broken',
            target: 'branch',
            enforcement: 'active',
            rules: [{ type: 'pull_request', pullRequest: {}, parameters: { foo: 'bar' } }],
          },
        ],
      }),
    ).toThrow(/sets both 'parameters' and a typed parameters block/);
  });
});

describe('addGitHubSettings additional sections', () => {
  test('labels map newName to new_name', () => {
    const raw = settingsOf({ labels: [{ name: 'bug', color: '#d73a4a', description: 'Broken', newName: 'defect' }] });
    expect(raw).toContain(
      'labels:\n  - name: bug\n    color: "#d73a4a"\n    description: Broken\n    new_name: defect\n',
    );
  });

  test('milestones are written', () => {
    const raw = settingsOf({ milestones: [{ title: 'v1', description: 'First', state: 'open' }] });
    expect(raw).toContain('milestones:\n  - title: v1\n    description: First\n    state: open\n');
  });

  test('collaborators are written', () => {
    const raw = settingsOf({ collaborators: [{ username: 'octocat', permission: 'push' }] });
    expect(raw).toContain('collaborators:\n  - username: octocat\n    permission: push\n');
  });

  test('teams are written', () => {
    const raw = settingsOf({ teams: [{ name: 'engineering', permission: 'maintain' }] });
    expect(raw).toContain('teams:\n  - name: engineering\n    permission: maintain\n');
  });

  test('environments are written with protected branches or custom branches', () => {
    const raw = settingsOf({
      environments: [
        {
          name: 'production',
          waitTimer: 5,
          reviewers: [{ id: 1, type: 'Team' }],
          deploymentBranchPolicy: { protectedBranches: true },
        },
        {
          name: 'staging',
          deploymentBranchPolicy: { customBranches: [{ name: 'main' }, { name: 'v*', type: 'tag' }] },
        },
      ],
    });
    expect(raw).toContain(
      'environments:\n  - name: production\n    wait_timer: 5\n    reviewers:\n      - id: 1\n        type: Team\n    deployment_branch_policy:\n      protected_branches: true\n',
    );
    expect(raw).toContain(
      '  - name: staging\n    deployment_branch_policy:\n      custom_branches:\n        - name: main\n        - name: v*\n          type: tag\n',
    );
  });

  test.each(SECTION_KEYS)('only %s is written when only %s is set', (key) => {
    const options: Record<string, unknown> = {
      labels: [{ name: 'bug', color: 'd73a4a' }],
      milestones: [{ title: 'v1' }],
      collaborators: [{ username: 'octocat', permission: 'pull' }],
      teams: [{ name: 'engineering', permission: 'pull' }],
      environments: [{ name: 'production' }],
    };
    const raw = settingsOf({ [key]: options[key] } as GitHubSettingsOptions);
    const written = SECTION_KEYS.filter((section) => new RegExp(`^${section}:`, 'm').test(raw));
    expect(written).toEqual([key]);
  });
});

describe('RocketleapRulesets', () => {
  test('main() defaults', () => {
    expect(RocketleapRulesets.main()).toMatchSnapshot();
  });

  test('main() with options', () => {
    expect(
      RocketleapRulesets.main({
        name: 'Release',
        refs: ['refs/heads/release/*'],
        requiredStatusChecks: ['build', 'lint'],
        copilotCodeReview: true,
        bypassActors: [{ actorId: 1, actorType: 'OrganizationAdmin' }],
        requiredApprovingReviewCount: 2,
      }),
    ).toMatchSnapshot();
  });

  test('requiredApprovingReviewCount defaults to 1 and can be overridden', () => {
    const count = (ruleset: ReturnType<typeof RocketleapRulesets.main>) =>
      ruleset.rules?.find((rule) => rule.type === 'pull_request')?.pullRequest?.requiredApprovingReviewCount;
    expect(count(RocketleapRulesets.main())).toBe(1);
    expect(count(RocketleapRulesets.development())).toBe(1);
    expect(count(RocketleapRulesets.production())).toBe(1);
    expect(count(RocketleapRulesets.production({ requiredApprovingReviewCount: 0 }))).toBe(0);
  });

  test('development() defaults', () => {
    expect(RocketleapRulesets.development()).toMatchSnapshot();
  });

  test('production() defaults: merge commits only, Build required, no Copilot review', () => {
    const production = RocketleapRulesets.production();
    expect(production.name).toBe('Production');
    expect(production.conditions?.refName?.include).toEqual(['refs/heads/production']);
    const types = production.rules?.map((rule) => rule.type);
    expect(types).toEqual(['deletion', 'non_fast_forward', 'pull_request', 'required_status_checks']);
    const pullRequest = production.rules?.find((rule) => rule.type === 'pull_request');
    expect(pullRequest?.pullRequest?.allowedMergeMethods).toEqual(['merge']);
    const checks = production.rules?.find((rule) => rule.type === 'required_status_checks');
    expect(checks?.requiredStatusChecks?.strictRequiredStatusChecksPolicy).toBe(false);
    expect(production).toMatchSnapshot();
  });

  test('production() with options keeps merge commits only', () => {
    const production = RocketleapRulesets.production({
      requiredStatusChecks: ['Build / build'],
      bypassActors: [{ actorId: 1, actorType: 'Integration' }],
    });
    expect(production.rules?.map((rule) => rule.type)).toEqual([
      'deletion',
      'non_fast_forward',
      'pull_request',
      'required_status_checks',
    ]);
    expect(production.rules?.find((rule) => rule.type === 'pull_request')?.pullRequest?.allowedMergeMethods).toEqual([
      'merge',
    ]);
    expect(production.bypassActors).toEqual([{ actorId: 1, actorType: 'Integration' }]);
  });

  test('pipeline adds the diff checks of pr-main.yml to main() and development(), of pr-production.yml to production()', () => {
    const pipeline = {
      stages: [
        { environment: 'test' },
        { environment: 'skip', diff: false },
        { environment: 'prod', workload: 'api', promotion: true },
      ],
    };
    const contexts = (ruleset: ReturnType<typeof RocketleapRulesets.main>) =>
      ruleset.rules
        ?.find((rule) => rule.type === 'required_status_checks')
        ?.requiredStatusChecks?.requiredStatusChecks?.map((check) => check.context);
    const mainChecks = ['Build / build', 'Diff test / diff', 'Diff prod (api) / diff'];
    expect(contexts(RocketleapRulesets.main({ pipeline }))).toEqual(mainChecks);
    expect(contexts(RocketleapRulesets.development({ pipeline }))).toEqual(mainChecks);
    expect(contexts(RocketleapRulesets.production({ pipeline }))).toEqual(['Build / build', 'Diff prod (api) / diff']);
    expect(contexts(RocketleapRulesets.main({ pipeline, requiredStatusChecks: ['build'] }))).toEqual([
      'build',
      'Diff test / diff',
      'Diff prod (api) / diff',
    ]);
  });

  test('main() and development() stay squash only', () => {
    for (const ruleset of [RocketleapRulesets.main(), RocketleapRulesets.development()]) {
      const checks = ruleset.rules?.find((rule) => rule.type === 'required_status_checks');
      expect(checks?.requiredStatusChecks?.strictRequiredStatusChecksPolicy).toBe(true);
      expect(ruleset.rules?.find((rule) => rule.type === 'pull_request')?.pullRequest?.allowedMergeMethods).toEqual([
        'squash',
      ]);
    }
  });

  test('development() with options', () => {
    expect(
      RocketleapRulesets.development({
        refs: ['refs/heads/dev'],
        requiredStatusChecks: [],
        copilotCodeReview: false,
      }),
    ).toMatchSnapshot();
  });
});
