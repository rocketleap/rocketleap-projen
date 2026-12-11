import { execFileSync, execSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Project } from 'projen';
import { synthSnapshot } from 'projen/lib/util/synth';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { parse } from 'yaml';

import { addActionPromotePrWorkflow } from '../src/common/workflows';

interface Step {
  readonly name?: string;
  readonly uses?: string;
  readonly run?: string;
  readonly with?: Record<string, unknown>;
}

function promoteSteps(): Step[] {
  const project = new Project({ name: 'test' });
  addActionPromotePrWorkflow(project);
  const workflow = parse(synthSnapshot(project)['.github/workflows/action-promote-pr.yml']);
  return workflow.jobs.pr.steps;
}

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

type MergeMethod = 'merge' | 'squash';

describe('action-promote-pr.yml', () => {
  let dir: string;
  let origin: string;
  let work: string;

  function git(cwd: string, ...args: string[]): string {
    return execFileSync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8', stdio: 'pipe' }).trim();
  }

  function commit(cwd: string, message: string, files: Record<string, string | null>): void {
    for (const [file, content] of Object.entries(files)) {
      if (content === null) {
        git(cwd, 'rm', '-q', file);
      } else {
        writeFileSync(join(cwd, file), content);
        git(cwd, 'add', file);
      }
    }
    git(cwd, 'commit', '-q', '-m', message);
  }

  function pushDev(message: string, files: Record<string, string | null>): void {
    git(work, 'checkout', '-q', 'dev');
    commit(work, message, files);
    git(work, 'push', '-q', 'origin', 'dev');
  }

  /** Runs every `run` step before create-pull-request in a fresh clone, as the job would. */
  function buildPromotionBranch(source: string, target: string): string {
    const runner = mkdtempSync(join(dir, 'runner-'));
    git(dir, 'clone', '-q', '-b', target, origin, runner);
    writeFileSync(join(dir, 'github-output'), '');
    for (const step of promoteSteps()) {
      if (step.uses?.startsWith('peter-evans/create-pull-request')) break;
      if (!step.run) continue;
      const script = step.run
        .replaceAll('${{ inputs.source-branch }}', source)
        .replaceAll('${{ inputs.target-branch }}', target);
      execSync(script, {
        cwd: runner,
        env: { ...GIT_ENV, GITHUB_OUTPUT: join(dir, 'github-output') },
        shell: '/bin/bash',
        stdio: 'pipe',
      });
    }
    return runner;
  }

  function promotedCommits(): string[] {
    return readFileSync(join(dir, 'github-output'), 'utf8')
      .split('\n')
      .filter((line) => line.startsWith('- '));
  }

  /** Whether the promotion branch merges into the target without conflicts, as GitHub checks mergeability. */
  function mergesCleanly(runner: string, target: string): boolean {
    const result = spawnSync('git', ['merge-tree', '--write-tree', `origin/${target}`, 'HEAD'], {
      cwd: runner,
      env: GIT_ENV,
    });
    return result.status === 0;
  }

  /** Merges the promotion PR into production the way GitHub does for the given merge method. */
  function mergePromotion(runner: string, method: MergeMethod): void {
    git(runner, 'push', '-q', '-f', 'origin', 'HEAD:refs/heads/promote-dev-to-production');
    git(work, 'fetch', '-q', 'origin');
    git(work, 'checkout', '-q', '-B', 'production', 'origin/production');
    if (method === 'merge') {
      git(work, 'merge', '-q', '--no-ff', '-m', 'Merge promote-dev-to-production', 'origin/promote-dev-to-production');
    } else {
      git(work, 'merge', '-q', '--squash', 'origin/promote-dev-to-production');
      git(work, 'commit', '-q', '-m', 'Promote dev to production');
    }
    git(work, 'push', '-q', 'origin', 'production');
    git(work, 'checkout', '-q', 'dev');
  }

  function setUp(method: MergeMethod): void {
    git(dir, 'init', '-q', '--bare', origin);
    git(dir, 'clone', '-q', origin, work);
    git(work, 'checkout', '-q', '-b', 'dev');
    commit(work, 'initial', { 'a.txt': '1\n', 'c.txt': 'c\n' });
    git(work, 'push', '-q', 'origin', 'dev', 'dev:production');

    pushDev('feat: a=2', { 'a.txt': '2\n' });
    mergePromotion(buildPromotionBranch('dev', 'production'), method);

    // Dev moves on, touching the same line and removing a file.
    pushDev('feat: a=3', { 'a.txt': '3\n', 'b.txt': 'b\n', 'c.txt': null });
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'promote-pr-'));
    origin = join(dir, 'origin.git');
    work = join(dir, 'work');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  describe('promotions merged into production with a merge commit', () => {
    beforeEach(() => setUp('merge'));

    function expectCleanPromotion(newCommit: string): void {
      const runner = buildPromotionBranch('dev', 'production');
      expect(git(runner, 'rev-parse', 'HEAD')).toBe(git(runner, 'rev-parse', 'origin/dev'));
      expect(mergesCleanly(runner, 'production')).toBe(true);
      const commits = promotedCommits();
      expect(commits).toHaveLength(1);
      expect(commits[0]).toContain(newCommit);

      mergePromotion(runner, 'merge');
      expect(git(work, 'rev-parse', 'origin/production^{tree}')).toBe(git(work, 'rev-parse', 'origin/dev^{tree}'));
    }

    test('two follow-up promotions in a row merge cleanly, carry the dev tree and list only the new commit', () => {
      expectCleanPromotion('feat: a=3');

      pushDev('feat: a=4', { 'a.txt': '4\n', 'b.txt': null });
      expectCleanPromotion('feat: a=4');
    });

    test('with nothing new on dev the PR body says the branches are identical', () => {
      expectCleanPromotion('feat: a=3');
      buildPromotionBranch('dev', 'production');
      expect(promotedCommits()).toEqual(['- No new commits; the branches are identical.']);
    });
  });

  test('a squash-merged promotion makes the next promotion PR conflict, which is why production is merge-only', () => {
    setUp('squash');
    const runner = buildPromotionBranch('dev', 'production');
    expect(mergesCleanly(runner, 'production')).toBe(false);
  });

  test('one promotion branch per source is updated in place and deleted once merged', () => {
    const cpr = promoteSteps().find((step) => step.uses?.startsWith('peter-evans/create-pull-request'));
    expect(cpr).toBeDefined();
    expect(cpr?.with).not.toHaveProperty('branch-suffix');
    expect(cpr?.with?.branch).toBe('promote-${{ inputs.source-branch }}-to-${{ inputs.target-branch }}');
    expect(cpr?.with?.['delete-branch']).toBe(true);
  });
});
