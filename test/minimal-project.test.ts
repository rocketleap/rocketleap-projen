import { Testing } from 'projen';
import { describe, expect, test } from 'vitest';

import { RocketleapPlatformMinimalProject } from '../src';

function synth(): Record<string, string> {
  const project = new RocketleapPlatformMinimalProject({
    name: 'test-templates',
    company: 'test',
    project: 'test-templates',
  });
  return Testing.synth(project);
}

describe('RocketleapPlatformMinimalProject workflows', () => {
  test('emits push-main.yml named "Push: Main Branch" on push to main with read-only contents and no secrets', () => {
    const yaml = synth()['.github/workflows/push-main.yml'];
    expect(yaml).toBeDefined();
    expect(yaml).toMatch(/^name:\s*['"]?Push: Main Branch['"]?$/m);
    expect(yaml).toMatch(/on:\s*\n\s+push:\s*\n\s+branches:\s*\n\s+-\s*main\s*\n/);
    expect(yaml).toMatch(/permissions:\s*\n\s+contents:\s*read\s*\n(?!\s+\w+:\s*(read|write))/);
    expect(yaml).not.toContain('secrets.');
  });

  test('emits action-build.yml as an install-only workflow_call workflow', () => {
    const yaml = synth()['.github/workflows/action-build.yml'];
    expect(yaml).toBeDefined();
    expect(yaml).toMatch(/^name:\s*['"]?Action: Build['"]?$/m);
    expect(yaml).toMatch(/on:\s*\n\s+workflow_call:/);
    expect(yaml).toMatch(/ref:\s*\n\s+description:/);
    expect(yaml).toContain('yarn install --immutable');
    expect(yaml).not.toContain('yarn build');
    expect(yaml).not.toContain('yarn test');
    expect(yaml).not.toMatch(/actions:\s*write/);
  });
});
