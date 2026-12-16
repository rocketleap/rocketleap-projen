import { Project, YamlFile } from 'projen';

import { diffCheckName, PipelineOptions, PromotionStrategy } from './workflows';

/**
 * The `repository` section of `.github/settings.yml`.
 *
 * The Settings app (https://github.com/apps/settings) sends these fields as one
 * `PATCH /repos/{owner}/{repo}` call, except `enableVulnerabilityAlerts` and
 * `enableAutomatedSecurityFixes`, which it applies through their own endpoints.
 * Because the PATCH is applied as a whole, one invalid field (for example a
 * `defaultBranch` that does not exist) makes the whole section fail.
 *
 * Fields left unset are not written, so the app leaves them unchanged on the repository.
 */
export interface GitHubRepositorySettings {
  /**
   * Repository name. Changing it renames the repository.
   *
   * @default - unchanged
   */
  readonly name?: string;

  /**
   * Short repository description.
   *
   * @default - unchanged
   */
  readonly description?: string;

  /**
   * URL shown as the repository website.
   *
   * @default - unchanged
   */
  readonly homepage?: string;

  /**
   * Repository topics. Written as the comma-separated string the app expects.
   *
   * The listed topics replace every topic on the repository. An empty list writes nothing,
   * so existing topics are kept.
   *
   * @default - unchanged
   */
  readonly topics?: string[];

  /**
   * Whether the repository is private. Anyone who can merge to the default branch can change
   * the repository visibility through this field.
   *
   * @default - unchanged
   */
  readonly private?: boolean;

  /**
   * Whether GitHub Issues is enabled.
   *
   * @default false
   */
  readonly hasIssues?: boolean;

  /**
   * Whether GitHub Projects is enabled for the repository.
   *
   * @default false
   */
  readonly hasProjects?: boolean;

  /**
   * Whether the wiki is enabled.
   *
   * @default false
   */
  readonly hasWiki?: boolean;

  /**
   * Whether downloads are enabled.
   *
   * @default - unchanged
   */
  readonly hasDownloads?: boolean;

  /**
   * Whether the repository is a template repository.
   *
   * @default - unchanged
   */
  readonly isTemplate?: boolean;

  /**
   * The default branch. The branch must exist on the repository, or the whole
   * `repository` section fails to apply.
   *
   * @default 'main'
   */
  readonly defaultBranch?: string;

  /**
   * Whether squash merging is allowed.
   *
   * @default true
   */
  readonly allowSquashMerge?: boolean;

  /**
   * Whether merge commits are allowed.
   *
   * @default false
   */
  readonly allowMergeCommit?: boolean;

  /**
   * Whether rebase merging is allowed.
   *
   * @default false
   */
  readonly allowRebaseMerge?: boolean;

  /**
   * Whether pull requests can be set to merge automatically once requirements are met.
   *
   * @default true
   */
  readonly allowAutoMerge?: boolean;

  /**
   * Whether the "Update branch" button is offered on pull requests that are behind the base branch.
   *
   * @default true
   */
  readonly allowUpdateBranch?: boolean;

  /**
   * Whether head branches are deleted automatically after a pull request is merged.
   *
   * @default true
   */
  readonly deleteBranchOnMerge?: boolean;

  /**
   * Title of squash merge commits: `PR_TITLE` or `COMMIT_OR_PR_TITLE`.
   *
   * @default 'COMMIT_OR_PR_TITLE'
   */
  readonly squashMergeCommitTitle?: string;

  /**
   * Message of squash merge commits: `PR_BODY`, `COMMIT_MESSAGES` or `BLANK`.
   *
   * @default 'COMMIT_MESSAGES'
   */
  readonly squashMergeCommitMessage?: string;

  /**
   * Title of merge commits: `PR_TITLE` or `MERGE_MESSAGE`.
   *
   * @default - unchanged
   */
  readonly mergeCommitTitle?: string;

  /**
   * Message of merge commits: `PR_BODY`, `PR_TITLE` or `BLANK`.
   *
   * @default - unchanged
   */
  readonly mergeCommitMessage?: string;

  /**
   * Whether the repository is archived. Archiving makes the repository read-only.
   *
   * @default - unchanged
   */
  readonly archived?: boolean;

  /**
   * Whether commits made through the GitHub web interface require a sign-off.
   *
   * @default - unchanged
   */
  readonly webCommitSignoffRequired?: boolean;

  /**
   * Whether Dependabot vulnerability alerts are enabled.
   *
   * @default - unchanged
   */
  readonly enableVulnerabilityAlerts?: boolean;

  /**
   * Whether Dependabot security updates are enabled.
   *
   * @default - unchanged
   */
  readonly enableAutomatedSecurityFixes?: boolean;
}

/**
 * A repository label in the `labels` section.
 */
export interface GitHubLabel {
  /**
   * Label name.
   */
  readonly name: string;

  /**
   * Label colour as a hex code, with or without a leading `#`.
   */
  readonly color: string;

  /**
   * Label description.
   *
   * @default - no description
   */
  readonly description?: string;

  /**
   * New name for the label. Renames the existing label `name` to this value and keeps it
   * on issues and pull requests.
   *
   * @default - not renamed
   */
  readonly newName?: string;
}

/**
 * A repository milestone in the `milestones` section.
 */
export interface GitHubMilestone {
  /**
   * Milestone title.
   */
  readonly title: string;

  /**
   * Milestone description.
   *
   * @default - no description
   */
  readonly description?: string;

  /**
   * Milestone state: `open` or `closed`.
   *
   * @default 'open'
   */
  readonly state?: string;
}

/**
 * A direct repository collaborator in the `collaborators` section.
 */
export interface GitHubCollaborator {
  /**
   * GitHub username.
   */
  readonly username: string;

  /**
   * Permission: `pull`, `triage`, `push`, `maintain` or `admin`.
   *
   * The app reads back only `pull`, `push` and `admin`, so `triage` and `maintain`
   * are re-applied on every sync. This is harmless.
   */
  readonly permission: string;
}

/**
 * A team with access to the repository in the `teams` section.
 */
export interface GitHubTeam {
  /**
   * Team slug.
   */
  readonly name: string;

  /**
   * Permission: `pull`, `triage`, `push`, `maintain` or `admin`.
   */
  readonly permission: string;
}

/**
 * A required reviewer of a deployment environment.
 */
export interface GitHubEnvironmentReviewer {
  /**
   * Numeric id of the user or team.
   */
  readonly id: number;

  /**
   * Reviewer type: `User` or `Team`.
   */
  readonly type: string;
}

/**
 * A branch or tag pattern allowed to deploy to an environment.
 */
export interface GitHubDeploymentBranch {
  /**
   * Name pattern, for example `main` or `release/*`.
   */
  readonly name: string;

  /**
   * Whether the pattern matches `branch` or `tag` names.
   *
   * @default 'branch'
   */
  readonly type?: string;
}

/**
 * Which branches may deploy to an environment. Set either `protectedBranches` or `customBranches`.
 */
export interface GitHubDeploymentBranchPolicy {
  /**
   * Only branches with branch protection rules may deploy.
   *
   * @default false
   */
  readonly protectedBranches?: boolean;

  /**
   * Only branches or tags matching these patterns may deploy.
   *
   * @default - no custom patterns
   */
  readonly customBranches?: GitHubDeploymentBranch[];
}

/**
 * A deployment environment in the `environments` section.
 */
export interface GitHubEnvironment {
  /**
   * Environment name. The app compares names in lower case.
   */
  readonly name: string;

  /**
   * Minutes to wait before a deployment job proceeds.
   *
   * @default - no wait timer
   */
  readonly waitTimer?: number;

  /**
   * Users or teams that must approve a deployment.
   *
   * @default - no required reviewers
   */
  readonly reviewers?: GitHubEnvironmentReviewer[];

  /**
   * Branches or tags allowed to deploy.
   *
   * @default - every branch may deploy
   */
  readonly deploymentBranchPolicy?: GitHubDeploymentBranchPolicy;
}

/**
 * Parameters of a `pull_request` ruleset rule.
 */
export interface GitHubRulesetPullRequestParameters {
  /**
   * Number of approving reviews required before merging.
   *
   * @default - GitHub default
   */
  readonly requiredApprovingReviewCount?: number;

  /**
   * Dismiss approvals when new commits are pushed.
   *
   * @default - GitHub default
   */
  readonly dismissStaleReviewsOnPush?: boolean;

  /**
   * Require a review from a code owner.
   *
   * @default - GitHub default
   */
  readonly requireCodeOwnerReview?: boolean;

  /**
   * Require approval of the most recent push by someone other than its author.
   *
   * @default - GitHub default
   */
  readonly requireLastPushApproval?: boolean;

  /**
   * Require every review thread to be resolved before merging.
   *
   * @default - GitHub default
   */
  readonly requiredReviewThreadResolution?: boolean;

  /**
   * Require an extra approval for changes that are not attributed to the pull request author.
   *
   * @default - GitHub default
   */
  readonly requireExtraApprovalForUnattributedChanges?: boolean;

  /**
   * Merge methods allowed for pull requests: `merge`, `squash` and/or `rebase`.
   *
   * @default - GitHub default
   */
  readonly allowedMergeMethods?: string[];
}

/**
 * A status check required by a `required_status_checks` ruleset rule.
 */
export interface GitHubRulesetStatusCheck {
  /**
   * Check name as reported by the check run, for example `Build / build`.
   */
  readonly context: string;

  /**
   * Id of the GitHub App that must report the check. `15368` is GitHub Actions.
   *
   * @default - any app
   */
  readonly integrationId?: number;
}

/**
 * Parameters of a `required_status_checks` ruleset rule.
 */
export interface GitHubRulesetRequiredStatusChecksParameters {
  /**
   * Require the branch to be up to date with the base branch before merging.
   *
   * @default - GitHub default
   */
  readonly strictRequiredStatusChecksPolicy?: boolean;

  /**
   * Allow creating a branch even when the checks would not pass.
   *
   * @default - GitHub default
   */
  readonly doNotEnforceOnCreate?: boolean;

  /**
   * Checks that must pass. A check that never reports blocks every merge.
   *
   * @default - no checks
   */
  readonly requiredStatusChecks?: GitHubRulesetStatusCheck[];
}

/**
 * Parameters of a `copilot_code_review` ruleset rule.
 */
export interface GitHubRulesetCopilotCodeReviewParameters {
  /**
   * Request a new Copilot review on every push.
   *
   * @default - GitHub default
   */
  readonly reviewOnPush?: boolean;

  /**
   * Request Copilot reviews on draft pull requests.
   *
   * @default - GitHub default
   */
  readonly reviewDraftPullRequests?: boolean;
}

/**
 * A rule inside a GitHub ruleset.
 *
 * Set at most one parameters field: the typed block that matches `type`, or `parameters`
 * for rule types without a typed block. Rule types without parameters (`deletion`,
 * `non_fast_forward`, ...) use only `type`.
 */
export interface GitHubRulesetRule {
  /**
   * Rule type, for example `deletion`, `non_fast_forward`, `pull_request`,
   * `required_status_checks`, `copilot_code_review` or `required_signatures`.
   */
  readonly type: string;

  /**
   * Parameters for a `pull_request` rule.
   *
   * @default - none
   */
  readonly pullRequest?: GitHubRulesetPullRequestParameters;

  /**
   * Parameters for a `required_status_checks` rule.
   *
   * @default - none
   */
  readonly requiredStatusChecks?: GitHubRulesetRequiredStatusChecksParameters;

  /**
   * Parameters for a `copilot_code_review` rule.
   *
   * @default - none
   */
  readonly copilotCodeReview?: GitHubRulesetCopilotCodeReviewParameters;

  /**
   * Parameters written verbatim, for rule types without a typed block (`commit_message_pattern`,
   * `workflows`, `code_scanning`, ...). Keys are not converted, so use the snake_case names of
   * the GitHub API. Setting this together with a typed block throws at synth.
   *
   * @default - none
   */
  readonly parameters?: { [key: string]: unknown };
}

/**
 * The `conditions.ref_name` block of a ruleset.
 */
export interface GitHubRulesetRefNameConditions {
  /**
   * Ref patterns the ruleset applies to, for example `refs/heads/main` or `~DEFAULT_BRANCH`.
   *
   * @default - none
   */
  readonly include?: string[];

  /**
   * Ref patterns excluded from the ruleset.
   *
   * @default - none
   */
  readonly exclude?: string[];
}

/**
 * Conditions that select the refs a ruleset applies to.
 */
export interface GitHubRulesetConditions {
  /**
   * Ref name patterns.
   *
   * @default - none
   */
  readonly refName?: GitHubRulesetRefNameConditions;
}

/**
 * An actor allowed to bypass a ruleset.
 */
export interface GitHubRulesetBypassActor {
  /**
   * Id of the actor: the app id for `Integration`, the team id for `Team`, the role id for
   * `RepositoryRole`.
   */
  readonly actorId: number;

  /**
   * Actor type: `Integration`, `OrganizationAdmin`, `RepositoryRole`, `Team` or `DeployKey`.
   */
  readonly actorType: string;

  /**
   * When the bypass applies: `always` or `pull_request`.
   *
   * @default - GitHub default (`always`)
   */
  readonly bypassMode?: string;
}

/**
 * A GitHub repository ruleset, see https://docs.github.com/en/rest/repos/rules.
 */
export interface GitHubRuleset {
  /**
   * Ruleset name. The app matches rulesets on the repository by name, so names must be unique.
   */
  readonly name: string;

  /**
   * What the ruleset targets: `branch` or `tag`.
   */
  readonly target: string;

  /**
   * Enforcement: `active`, `evaluate` or `disabled`.
   */
  readonly enforcement: string;

  /**
   * Actors that may bypass the ruleset. An actor that bypasses the ruleset on the repository
   * today but is not listed here loses the bypass when the app syncs.
   *
   * @default - no bypass actors
   */
  readonly bypassActors?: GitHubRulesetBypassActor[];

  /**
   * Refs the ruleset applies to.
   *
   * @default - none
   */
  readonly conditions?: GitHubRulesetConditions;

  /**
   * Rules enforced on matching refs.
   *
   * @default - none
   */
  readonly rules?: GitHubRulesetRule[];
}

/**
 * Options for the Rocketleap ruleset factories on {@link RocketleapRulesets}.
 */
export interface RocketleapRulesetOptions {
  /**
   * Ruleset name.
   *
   * @default - 'Main' for `RocketleapRulesets.main()`, 'Development' for `RocketleapRulesets.development()`,
   * 'Production' for `RocketleapRulesets.production()`
   */
  readonly name?: string;

  /**
   * Ref patterns the ruleset applies to.
   *
   * @default - ['refs/heads/main'] for `main()`, ['~DEFAULT_BRANCH'] for `development()`,
   * ['refs/heads/production'] for `production()`
   */
  readonly refs?: string[];

  /**
   * Status checks that must pass, as GitHub Actions check names. An empty list omits the
   * `required_status_checks` rule, for repositories without a pull request workflow.
   *
   * @default ['Build / build']
   */
  readonly requiredStatusChecks?: string[];

  /**
   * Pipeline whose `Diff <stage> / diff` checks the ruleset requires next to `requiredStatusChecks`:
   * every stage with diff enabled for `main()` and `development()` (the checks of `pr-main.yml`),
   * the stages marked `promotion: true` with diff enabled for `production()` (the checks of
   * `pr-production.yml`, none under `PromotionStrategy.DIRECT`). A merge then waits for the
   * `cdk diff` of every stage it changes.
   *
   * @default - no diff checks
   */
  readonly pipeline?: PipelineOptions;

  /**
   * Whether to add a `copilot_code_review` rule (not on push, not on drafts).
   *
   * @default - false for `main()` and `production()`, true for `development()`
   */
  readonly copilotCodeReview?: boolean;

  /**
   * Actors that may bypass the ruleset.
   *
   * @default - no bypass actors
   */
  readonly bypassActors?: GitHubRulesetBypassActor[];

  /**
   * Approving reviews a pull request needs before it can merge. GitHub accepts 0 to 10.
   *
   * Set `0` on a single-maintainer repository, where the author cannot approve their own pull requests.
   *
   * @default 1
   */
  readonly requiredApprovingReviewCount?: number;
}

interface RocketleapRulesetDefaults {
  readonly name: string;
  readonly refs: string[];
  readonly copilotCodeReview: boolean;
  readonly allowedMergeMethods?: string[];
  readonly requiredStatusChecks?: string[];
  readonly strictRequiredStatusChecksPolicy?: boolean;
  readonly diffPromotedStagesOnly?: boolean;
}

const DEFAULT_REQUIRED_STATUS_CHECKS = ['Build / build'];
const GITHUB_ACTIONS_INTEGRATION_ID = 15368;

function diffChecks(pipeline: PipelineOptions | undefined, promotedOnly: boolean): string[] {
  if (!pipeline) return [];
  const stages = (pipeline.stages ?? []).filter((stage) => stage.diff !== false);
  if (!promotedOnly) return stages.map(diffCheckName);
  const strategy = pipeline.promotionStrategy ?? PromotionStrategy.PR;
  return strategy === PromotionStrategy.PR ? stages.filter((stage) => stage.promotion).map(diffCheckName) : [];
}

function rocketleapRuleset(defaults: RocketleapRulesetDefaults, options: RocketleapRulesetOptions = {}): GitHubRuleset {
  const checks = [
    ...(options.requiredStatusChecks ?? defaults.requiredStatusChecks ?? DEFAULT_REQUIRED_STATUS_CHECKS),
    ...diffChecks(options.pipeline, defaults.diffPromotedStagesOnly ?? false),
  ];
  const rules: GitHubRulesetRule[] = [
    { type: 'deletion' },
    { type: 'non_fast_forward' },
    {
      type: 'pull_request',
      pullRequest: {
        requiredApprovingReviewCount: options.requiredApprovingReviewCount ?? 1,
        dismissStaleReviewsOnPush: true,
        requireCodeOwnerReview: false,
        requireLastPushApproval: false,
        requiredReviewThreadResolution: true,
        requireExtraApprovalForUnattributedChanges: true,
        allowedMergeMethods: defaults.allowedMergeMethods ?? ['squash'],
      },
    },
  ];
  if (checks.length > 0) {
    rules.push({
      type: 'required_status_checks',
      requiredStatusChecks: {
        strictRequiredStatusChecksPolicy: defaults.strictRequiredStatusChecksPolicy ?? true,
        doNotEnforceOnCreate: false,
        requiredStatusChecks: checks.map((context) => ({ context, integrationId: GITHUB_ACTIONS_INTEGRATION_ID })),
      },
    });
  }
  if (options.copilotCodeReview ?? defaults.copilotCodeReview) {
    rules.push({
      type: 'copilot_code_review',
      copilotCodeReview: { reviewOnPush: false, reviewDraftPullRequests: false },
    });
  }

  return {
    name: options.name ?? defaults.name,
    target: 'branch',
    enforcement: 'active',
    ...(options.bypassActors ? { bypassActors: options.bypassActors } : {}),
    conditions: { refName: { include: options.refs ?? defaults.refs, exclude: [] } },
    rules,
  };
}

/**
 * Factories for the branch rulesets Rocketleap uses.
 *
 * Every ruleset blocks branch deletion and force pushes, requires a pull request (one approving review,
 * stale reviews dismissed on push, review threads resolved, extra approval for unattributed
 * changes) and requires the given status checks. `main()` and `development()` allow squash
 * merges only and require the branch to be up to date, `production()` merge commits only.
 */
export class RocketleapRulesets {
  /**
   * The `Main` ruleset on `refs/heads/main`, without Copilot code review.
   *
   * This is the default ruleset of `.github/settings.yml`.
   */
  public static main(options?: RocketleapRulesetOptions): GitHubRuleset {
    return rocketleapRuleset({ name: 'Main', refs: ['refs/heads/main'], copilotCodeReview: false }, options);
  }

  /**
   * The `Development` ruleset on the default branch (`~DEFAULT_BRANCH`), with Copilot code review.
   *
   * Add it to `rulesets` on a repository that develops on a default branch other than `main`,
   * such as `dev`.
   */
  public static development(options?: RocketleapRulesetOptions): GitHubRuleset {
    return rocketleapRuleset({ name: 'Development', refs: ['~DEFAULT_BRANCH'], copilotCodeReview: true }, options);
  }

  /**
   * The `Production` ruleset on `refs/heads/production`, allowing merge commits only and
   * without Copilot code review.
   *
   * Promotion PRs must be merged with a merge commit so the promoted branch becomes an
   * ancestor of `production`; a squash-merged promotion makes the next promotion PR conflict.
   * Pass `pipeline` so a promotion cannot merge before the production `cdk diff` has run. GitHub holds `pull_request` runs on PRs opened with
   * `GITHUB_TOKEN` until a maintainer approves them, so the checks report once approved.
   * The branch need not be up to date: a promotion branch is the source branch as-is, which
   * never contains the merge commits on `production`.
   */
  public static production(options?: RocketleapRulesetOptions): GitHubRuleset {
    return rocketleapRuleset(
      {
        name: 'Production',
        refs: ['refs/heads/production'],
        copilotCodeReview: false,
        allowedMergeMethods: ['merge'],
        strictRequiredStatusChecksPolicy: false,
        diffPromotedStagesOnly: true,
      },
      options,
    );
  }

  private constructor() {}
}

/**
 * Options for `.github/settings.yml`, the configuration file of the Settings GitHub App
 * (https://github.com/apps/settings).
 *
 * The file is written exactly as given; it replaces the Rocketleap settings
 * ({@link ROCKETLEAP_GITHUB_SETTINGS}) entirely. Spread `ROCKETLEAP_GITHUB_SETTINGS` to keep parts
 * of them. The file has no effect until the Settings app is installed on the repository.
 *
 * Anyone who can merge a change to this file on the default branch controls the repository
 * settings, rulesets and, when set, access through `collaborators` and `teams`.
 */
export interface GitHubSettingsOptions {
  /**
   * Repository settings.
   *
   * @default - repository settings are not managed
   */
  readonly repository?: GitHubRepositorySettings;

  /**
   * Branch and tag rulesets. Ruleset names must be unique.
   *
   * The app deletes every ruleset on the repository that is not in the file. An empty list
   * leaves the `rulesets` section out, so existing rulesets are not touched.
   *
   * @default - rulesets are not managed
   */
  readonly rulesets?: GitHubRuleset[];

  /**
   * Repository labels.
   *
   * Warning: when set, the app deletes every label on the repository that is not listed,
   * including the GitHub default labels.
   *
   * @default - labels are not managed
   */
  readonly labels?: GitHubLabel[];

  /**
   * Repository milestones.
   *
   * Warning: when set, the app deletes every milestone on the repository that is not listed.
   *
   * @default - milestones are not managed
   */
  readonly milestones?: GitHubMilestone[];

  /**
   * Direct repository collaborators.
   *
   * Warning: when set, the app removes every direct collaborator that is not listed. This
   * grants repository access up to `admin` to whoever can merge to the default branch.
   *
   * @default - collaborators are not managed
   */
  readonly collaborators?: GitHubCollaborator[];

  /**
   * Teams with access to the repository.
   *
   * Warning: when set, the app removes every team that is not listed. This grants repository
   * access up to `admin` to whoever can merge to the default branch.
   *
   * @default - teams are not managed
   */
  readonly teams?: GitHubTeam[];

  /**
   * Deployment environments.
   *
   * Warning: when set, the app deletes every environment on the repository that is not listed,
   * including the environments the CDK pipeline deploys to and their secrets.
   *
   * @default - environments are not managed
   */
  readonly environments?: GitHubEnvironment[];
}

/**
 * The Rocketleap repository settings written to the `repository` section. Merge commits are
 * allowed only so the `Production` ruleset can require them; the other rulesets allow squash only.
 */
export const ROCKETLEAP_REPOSITORY_SETTINGS: GitHubRepositorySettings = {
  allowSquashMerge: true,
  allowMergeCommit: true,
  allowRebaseMerge: false,
  squashMergeCommitTitle: 'COMMIT_OR_PR_TITLE',
  squashMergeCommitMessage: 'COMMIT_MESSAGES',
  deleteBranchOnMerge: true,
  allowAutoMerge: true,
  allowUpdateBranch: true,
  hasIssues: false,
  hasProjects: false,
  hasWiki: false,
  defaultBranch: 'main',
};

/**
 * The Rocketleap settings, written by {@link addGitHubSettings} without options.
 */
export const ROCKETLEAP_GITHUB_SETTINGS: GitHubSettingsOptions = {
  repository: ROCKETLEAP_REPOSITORY_SETTINGS,
  rulesets: [RocketleapRulesets.main(), RocketleapRulesets.production()],
};

/**
 * Emits `.github/settings.yml` for the Settings GitHub App (https://github.com/apps/settings),
 * marked `linguist-generated`.
 *
 * Writes `options`, or {@link ROCKETLEAP_GITHUB_SETTINGS} when none are given.
 * Use `addOverride(path, value)` on the returned file for fields the options do not model.
 * Only the eight top-level sections the app knows are valid; any other key fails the sync.
 */
export function addGitHubSettings(
  project: Project,
  options: GitHubSettingsOptions = ROCKETLEAP_GITHUB_SETTINGS,
): YamlFile {
  const file = new YamlFile(project, '.github/settings.yml', {
    obj: toSettingsSchema(options),
  });

  project.annotateGenerated('/.github/settings.yml');

  return file;
}

function toSettingsSchema(options: GitHubSettingsOptions): Record<string, unknown> {
  const rulesets = options.rulesets ?? [];
  assertUniqueRulesetNames(rulesets);

  return prune({
    repository: options.repository ? repositoryToSnake(options.repository) : undefined,
    labels: options.labels?.map(camelToSnake),
    milestones: options.milestones?.map(camelToSnake),
    collaborators: options.collaborators?.map(camelToSnake),
    teams: options.teams?.map(camelToSnake),
    environments: options.environments?.map(environmentToSnake),
    rulesets: rulesets.length > 0 ? rulesets.map(rulesetToSnake) : undefined,
  });
}

function assertUniqueRulesetNames(rulesets: GitHubRuleset[]): void {
  const seen = new Set<string>();
  for (const ruleset of rulesets) {
    if (seen.has(ruleset.name)) {
      throw new Error(
        `Duplicate GitHub ruleset name '${ruleset.name}' in .github/settings.yml. Ruleset names must be unique.`,
      );
    }
    seen.add(ruleset.name);
  }
}

function repositoryToSnake(repository: GitHubRepositorySettings): Record<string, unknown> {
  const { topics, ...rest } = repository;
  return prune({
    ...camelToSnake(rest),
    topics: topics && topics.length > 0 ? topics.join(', ') : undefined,
  });
}

function environmentToSnake(environment: GitHubEnvironment): Record<string, unknown> {
  const policy = environment.deploymentBranchPolicy;
  return prune({
    name: environment.name,
    wait_timer: environment.waitTimer,
    reviewers: environment.reviewers?.map(camelToSnake),
    deployment_branch_policy: policy
      ? prune({
          protected_branches: policy.protectedBranches,
          custom_branches: policy.customBranches?.map(camelToSnake),
        })
      : undefined,
  });
}

function rulesetToSnake(ruleset: GitHubRuleset): Record<string, unknown> {
  return prune({
    name: ruleset.name,
    target: ruleset.target,
    enforcement: ruleset.enforcement,
    bypass_actors: ruleset.bypassActors?.map(camelToSnake),
    conditions: ruleset.conditions ? conditionsToSnake(ruleset.conditions) : undefined,
    rules: ruleset.rules?.map(ruleToSnake),
  });
}

function conditionsToSnake(conditions: GitHubRulesetConditions): Record<string, unknown> {
  return prune({
    ref_name: conditions.refName ? camelToSnake(conditions.refName) : undefined,
  });
}

function ruleToSnake(rule: GitHubRulesetRule): Record<string, unknown> {
  const typed = rule.pullRequest
    ? camelToSnake(rule.pullRequest)
    : rule.requiredStatusChecks
      ? requiredStatusChecksParametersToSnake(rule.requiredStatusChecks)
      : rule.copilotCodeReview
        ? camelToSnake(rule.copilotCodeReview)
        : undefined;

  if (typed && rule.parameters) {
    throw new Error(
      `GitHub ruleset rule '${rule.type}' sets both 'parameters' and a typed parameters block. Use one of them.`,
    );
  }

  return prune({
    type: rule.type,
    parameters: typed ?? rule.parameters,
  });
}

function requiredStatusChecksParametersToSnake(
  parameters: GitHubRulesetRequiredStatusChecksParameters,
): Record<string, unknown> {
  return prune({
    strict_required_status_checks_policy: parameters.strictRequiredStatusChecksPolicy,
    do_not_enforce_on_create: parameters.doNotEnforceOnCreate,
    required_status_checks: parameters.requiredStatusChecks?.map(camelToSnake),
  });
}

function camelToSnake(obj: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;
    const snake = key.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
    out[snake] = value;
  }
  return out;
}

function prune<T extends object>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) out[key] = value;
  }
  return out as Partial<T>;
}
