import { Project, YamlFile } from 'projen';

/**
 * Emits the two stub workflows that the release workflows expect on a repo without a CDK pipeline.
 *
 *  - `.github/workflows/push-main.yml`, named `Push: Main Branch`, runs a no-op job on every push to
 *    `main`. Workflows that chain off main pushes through `workflow_run` on that name (such as the tag
 *    release workflow) need it to exist.
 *  - `.github/workflows/action-build.yml`, named `Action: Build`, is a reusable `workflow_call` workflow
 *    that checks out the given `ref` and runs `yarn install --immutable`.
 *
 * @param project The project to add the workflows to.
 */
export function addMinimalCiStubs(project: Project): void {
  new YamlFile(project, '.github/workflows/action-build.yml', {
    obj: {
      name: 'Action: Build',
      on: {
        workflow_call: {
          inputs: {
            ref: {
              description: 'Git ref to checkout. Defaults to the PR head ref when called from a pull request.',
              required: false,
              type: 'string',
              default: '',
            },
          },
        },
      },
      env: {
        GITHUB_TOKEN: '${{ secrets.GITHUB_TOKEN }}',
      },
      permissions: {
        contents: 'read',
        packages: 'read',
      },
      jobs: {
        build: {
          'runs-on': 'ubuntu-latest',
          'steps': [
            {
              name: 'Checkout',
              uses: 'actions/checkout@v6',
              with: {
                ref: '${{ inputs.ref || github.event.pull_request.head.ref || github.ref }}',
                repository: '${{ github.event.pull_request.head.repo.full_name || github.repository }}',
              },
            },
            {
              name: 'Enable Corepack',
              run: 'corepack enable',
            },
            {
              uses: 'actions/setup-node@v6',
              with: {
                'node-version': '24',
                'cache': 'yarn',
              },
            },
            {
              name: 'Install dependencies',
              run: 'yarn install --immutable',
            },
          ],
        },
      },
    },
  });

  new YamlFile(project, '.github/workflows/push-main.yml', {
    obj: {
      // The tag release workflow matches this exact name in its workflow_run trigger.
      name: 'Push: Main Branch',
      on: {
        push: {
          branches: ['main'],
        },
      },
      permissions: {
        contents: 'read',
      },
      jobs: {
        'no-op': {
          'runs-on': 'ubuntu-latest',
          'steps': [
            {
              name: 'Acknowledge push to main',
              run: 'echo "main advanced to ${{ github.sha }}; tag-release will take it from here."',
            },
          ],
        },
      },
    },
  });
}
