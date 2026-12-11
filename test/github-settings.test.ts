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
  ROCKETLEAP_GITHUB_SETTINGS,
  shouldEmitGitHubSettings,
} from '../src';

const SETTINGS = '.github/settings.yml';

interface SwitchOptions {
  readonly githubSettings?: boolean;
  readonly githubSettingsOptions?: GitHubSettingsOptions;
}

const projectTypes: Array<[string, (options: SwitchOptions) => Project]> = [
  [
    'Platform',
    (options) =>
      new RocketleapPlatformCdkProject({
        company: 'test',
        project: 'test-cdk',
        pipeline: { stages: [{ environment: 'test' }, { environment: 'prod', promotion: true }] },
        ...options,
      }),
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
  ],
  ['Library', (options) => new RocketleapLibraryCdkProject({ company: 'test', project: 'test-cdk', ...options })],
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

describe.each(projectTypes)('%s project', (_name, factory) => {
  test('does not emit .github/settings.yml by default', () => {
    expect(Testing.synth(factory({}))[SETTINGS]).toBeUndefined();
  });

  test('githubSettings: true emits the Rocketleap defaults', () => {
    const snapshot = Testing.synth(factory({ githubSettings: true }));
    const raw = snapshot[SETTINGS];
    expect(raw).toBeDefined();
    expect(raw).toContain('default_branch: main');
    expect(rulesetNames(raw)).toEqual(['Main']);
    expect(snapshot['.gitattributes']).toMatch(/^\/\.github\/settings\.yml.*linguist-generated/m);
    expect(raw).toMatchSnapshot();
  });

  test('githubSettingsOptions alone emits the file with the options applied', () => {
    const raw = Testing.synth(factory({ githubSettingsOptions: { repository: { hasIssues: true } } }))[SETTINGS];
    expect(raw).toContain('has_issues: true');
    expect(rulesetNames(raw)).toEqual(['Main']);
  });

  test('githubSettings: false wins over githubSettingsOptions', () => {
    const snapshot = Testing.synth(
      factory({ githubSettings: false, githubSettingsOptions: { repository: { hasIssues: true } } }),
    );
    expect(snapshot[SETTINGS]).toBeUndefined();
  });
});

describe('shouldEmitGitHubSettings', () => {
  test.each([
    [undefined, undefined, false],
    [true, undefined, true],
    [false, undefined, false],
    [undefined, {}, true],
    [true, {}, true],
    [false, {}, false],
  ])('enabled=%p options=%p returns %p', (enabled, options, expected) => {
    expect(shouldEmitGitHubSettings(enabled, options)).toBe(expected);
  });
});

describe('addGitHubSettings defaults', () => {
  const raw = settingsOf();

  test('writes the Rocketleap repository settings with default_branch main', () => {
    for (const line of [
      'allow_squash_merge: true',
      'allow_merge_commit: false',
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

  test('writes only the Main ruleset, on refs/heads/main, without Copilot review', () => {
    expect(rulesetNames(raw)).toEqual(['Main']);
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

describe('addGitHubSettings repository', () => {
  test('a single override keeps every other default and the Main ruleset', () => {
    const defaults = settingsOf();
    const raw = settingsOf({ repository: { hasIssues: true } });
    expect(raw).toEqual(defaults.replace('has_issues: false', 'has_issues: true'));
    expect(rulesetNames(raw)).toEqual(['Main']);
  });

  test('is merged field by field over the defaults', () => {
    const raw = settingsOf({ repository: { defaultBranch: 'dev', description: 'Example' } });
    expect(raw).toContain('default_branch: dev');
    expect(raw).toContain('description: Example');
    expect(raw).toContain('allow_squash_merge: true');
  });

  test('an undefined field does not drop the default', () => {
    expect(settingsOf({ repository: { hasWiki: undefined } })).toContain('has_wiki: false');
  });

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
  test('requiredStatusChecks replaces the checks of the default Main ruleset', () => {
    const main = rulesetBlock(settingsOf({ requiredStatusChecks: ['build'] }), 'Main');
    expect(main).toContain('- context: build\n');
    expect(main).not.toContain('Build / build');
  });

  test('empty requiredStatusChecks omits the required_status_checks rule', () => {
    const main = rulesetBlock(settingsOf({ requiredStatusChecks: [] }), 'Main');
    expect(main).toContain('type: pull_request');
    expect(main).not.toContain('required_status_checks');
  });

  test('requiredStatusChecks is ignored when rulesets is set', () => {
    const raw = settingsOf({ requiredStatusChecks: ['ignored'], rulesets: [RocketleapRulesets.main()] });
    expect(raw).not.toContain('ignored');
    expect(raw).toContain('- context: Build / build');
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

  test('additionalRulesets is appended after the default Main ruleset', () => {
    const raw = settingsOf({ additionalRulesets: [RocketleapRulesets.development()] });
    expect(rulesetNames(raw)).toEqual(['Main', 'Development']);
  });

  test('additionalRulesets is appended after a custom rulesets list', () => {
    const raw = settingsOf({
      rulesets: [RocketleapRulesets.main({ name: 'Custom' })],
      additionalRulesets: [RocketleapRulesets.main({ name: 'Release', refs: ['refs/heads/release/*'] })],
    });
    expect(rulesetNames(raw)).toEqual(['Custom', 'Release']);
    expect(rulesetBlock(raw, 'Release')).toContain('- refs/heads/release/*');
  });

  test('additionalRulesets is written alone when rulesets is empty', () => {
    const raw = settingsOf({ rulesets: [], additionalRulesets: [RocketleapRulesets.development()] });
    expect(rulesetNames(raw)).toEqual(['Development']);
  });

  test('duplicate ruleset names throw and name the duplicate', () => {
    expect(() => settingsOf({ additionalRulesets: [RocketleapRulesets.main()] })).toThrow(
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
      }),
    ).toMatchSnapshot();
  });

  test('development() defaults', () => {
    expect(RocketleapRulesets.development()).toMatchSnapshot();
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
