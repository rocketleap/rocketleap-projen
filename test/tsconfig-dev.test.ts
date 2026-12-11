import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { Testing } from 'projen';
import * as ts from 'typescript';
import { expect, test } from 'vitest';

import { RocketleapLibraryCdkProject, RocketleapPlatformCdkProject, RocketleapWorkloadCdkProject } from '../src';

const pipeline = { stages: [{ environment: 'test' }, { environment: 'prod', promotion: true }] };

test.each([
  ['platform', () => new RocketleapPlatformCdkProject({ company: 'test', project: 'test-cdk', pipeline })],
  ['workload', () => new RocketleapWorkloadCdkProject({ company: 'test', project: 'test-cdk', pipeline })],
  ['library', () => new RocketleapLibraryCdkProject({ company: 'test', project: 'test-cdk' })],
])('%s project dev tsconfig has valid compiler options', (_, createProject) => {
  const project = createProject();
  const snapshot = Testing.synth(project);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsconfig-dev-'));
  try {
    const write = (file: string, content: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), content);
    };
    for (const file of [project.tsconfig!.fileName, project.tsconfigDev.fileName]) {
      write(file, JSON.stringify(snapshot[file]));
    }
    write('src/index.ts', 'export {};\n');
    write('test/index.test.ts', 'export {};\n');

    const parsed = ts.getParsedCommandLineOfConfigFile(path.join(dir, project.tsconfigDev.fileName), undefined, {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (d) => {
        throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n'));
      },
    })!;
    const diagnostics = [
      ...parsed.errors,
      ...ts.createProgram({ rootNames: [], options: parsed.options }).getOptionsDiagnostics(),
    ];

    expect(diagnostics.map((d) => `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`)).toEqual([]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
