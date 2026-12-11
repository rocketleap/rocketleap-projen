import { execFileSync, execSync } from 'node:child_process';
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

describe('action-promote-pr.yml against a squash-only repository', () => {
  let dir: string;
  let origin: string;

  function git(cwd: string, ...args: string[]): string {
    return execFileSync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8' }).trim();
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

  /** Runs every `run` step before create-pull-request, then commits what is left as the action would. */
  function buildPromotionBranch(source: string, target: string): string {
    const runner = join(dir, 'runner');
    git(dir, 'clone', '-q', '-b', target, origin, runner);
    const output = join(dir, 'github-output');
    writeFileSync(output, '');
    for (const step of promoteSteps()) {
      if (step.uses?.startsWith('peter-evans/create-pull-request')) break;
      if (!step.run) continue;
      const script = step.run
        .replaceAll('${{ inputs.source-branch }}', source)
        .replaceAll('${{ inputs.target-branch }}', target);
      execSync(script, { cwd: runner, env: { ...GIT_ENV, GITHUB_OUTPUT: output }, shell: '/bin/bash' });
    }
    if (git(runner, 'status', '--porcelain') !== '') {
      git(runner, 'add', '-A');
      git(runner, 'commit', '-q', '-m', 'promotion');
    }
    return runner;
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'promote-pr-'));
    origin = join(dir, 'origin.git');
    git(dir, 'init', '-q', '--bare', origin);
    const work = join(dir, 'work');
    git(dir, 'clone', '-q', origin, work);
    git(work, 'checkout', '-q', '-b', 'dev');
    commit(work, 'initial', { 'a.txt': '1\n', 'c.txt': 'c\n' });
    git(work, 'push', '-q', 'origin', 'dev', 'dev:production');

    // First promotion, squash-merged: production gets a new commit dev never sees.
    commit(work, 'feat: a=2', { 'a.txt': '2\n' });
    git(work, 'push', '-q', 'origin', 'dev');
    git(work, 'checkout', '-q', '-b', 'production', 'origin/production');
    commit(work, 'Promote dev to production (#1)', { 'a.txt': '2\n' });
    git(work, 'push', '-q', 'origin', 'production');

    // Dev moves on, touching the same line and removing a file.
    git(work, 'checkout', '-q', 'dev');
    commit(work, 'feat: a=3', { 'a.txt': '3\n', 'b.txt': 'b\n', 'c.txt': null });
    git(work, 'push', '-q', 'origin', 'dev');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test('the promotion branch sits on top of production, so the PR cannot conflict', () => {
    const runner = buildPromotionBranch('dev', 'production');
    expect(() => git(runner, 'merge-base', '--is-ancestor', 'origin/production', 'HEAD')).not.toThrow();
  });

  test('the promotion branch has exactly the tree of the promoted branch', () => {
    const runner = buildPromotionBranch('dev', 'production');
    expect(git(runner, 'rev-parse', 'HEAD^{tree}')).toBe(git(runner, 'rev-parse', 'origin/dev^{tree}'));
  });

  function promotedCommits(): string[] {
    return readFileSync(join(dir, 'github-output'), 'utf8')
      .split('\n')
      .filter((line) => line.startsWith('- '));
  }

  test('the PR body lists only the commits since the last promotion', () => {
    buildPromotionBranch('dev', 'production');
    const commits = promotedCommits();
    expect(commits).toHaveLength(1);
    expect(commits[0]).toContain('feat: a=3');
  });

  test('the PR body falls back to the commits missing from production when no promoted state is found', () => {
    const work = join(dir, 'work');
    git(work, 'checkout', '-q', 'production');
    commit(work, 'fix: hotfix on production', { 'c.txt': 'hotfix\n' });
    git(work, 'push', '-q', 'origin', 'production');
    buildPromotionBranch('dev', 'production');
    const commits = promotedCommits();
    expect(commits).toHaveLength(2);
    expect(commits[0]).toContain('feat: a=3');
    expect(commits[1]).toContain('feat: a=2');
  });

  test('one promotion branch is updated per run instead of a new timestamped branch', () => {
    const cpr = promoteSteps().find((step) => step.uses?.startsWith('peter-evans/create-pull-request'));
    expect(cpr).toBeDefined();
    expect(JSON.stringify(cpr)).not.toContain('branch-suffix');
  });
});
