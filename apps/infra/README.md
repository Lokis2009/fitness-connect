# infra

AWS CDK (TypeScript) for the shared **dev** environment. Design and cost choices: [`docs/plans/dev-environment.md`](../../docs/plans/dev-environment.md). Decisions D22 and D23 in [`Architecture.md`](../../Architecture.md).

| Stack           | What it holds                                                                          | Deployed by |
| --------------- | -------------------------------------------------------------------------------------- | ----------- |
| `fc-dev-github` | GitHub OIDC provider and the `fc-dev-github-deploy` role                               | you, once   |
| `fc-dev-base`   | VPC (no NAT), security groups, ECR, RDS PostgreSQL 16, secrets, ECS cluster, log group | pipeline    |
| `fc-dev-api`    | ALB, task definitions (`api`, `migrate`, `seed`), Fargate service                      | pipeline    |
| `fc-dev-web`    | S3 bucket, CloudFront functions, one distribution per Angular app                      | pipeline    |

Environment settings (region, GitHub repository) are in `src/config.ts`.

## Everyday commands

```sh
pnpm nx run infra:build        # type check + cdk synth (no AWS credentials needed)
pnpm nx run infra:test         # CDK assertion tests
pnpm nx run infra:diff         # what a deploy would change (needs AWS credentials)
```

## First-time setup

You need AWS credentials for the target account with administrator rights, and admin rights on the GitHub repository.

1. **Bootstrap CDK** in the account and region (once per account and region):

   ```sh
   cd apps/infra
   pnpm exec cdk bootstrap aws://<account-id>/eu-central-1
   ```

2. **Create the GitHub trust and deploy role** (once):

   ```sh
   pnpm nx run infra:deploy-github
   ```

   Note the `DeployRoleArn` output. If the account already has the GitHub OIDC provider (`aws iam list-open-id-connect-providers`), set `existingGithubOidcProviderArn` for `dev` in `src/config.ts` first; an account can only have one.

3. **Configure GitHub**: create the environment `dev` (Settings, Environments) and add these variables to it:
   - `AWS_ROLE_ARN`: the `DeployRoleArn` from step 2
   - `AWS_REGION`: `eu-central-1` (optional, this is the default)

   Add required reviewers to the environment if deployments should wait for approval.

4. **Run the first deployment**: Actions, `Deploy dev`, Run workflow. It takes about 20 minutes the first time (RDS and CloudFront creation). Later runs start by themselves when `CI` passes on `main`.

The workflow prints the three app URLs in its smoke test step, and `pnpm nx run infra:deploy-web` writes them to `dist/apps/infra/outputs-web.json`.

## Signing in on dev

Dev serves the development builds, so each app has the dev login (`/dev-login`) with the seeded users `client@example.com`, `trainer@example.com`, `admin@example.com` (password `password`). Anyone who knows an app URL can sign in. Keep real personal data out of this environment.

## Operating notes

- **Logs**: CloudWatch log group `/fc/dev/api`, streams `api/api/<task>`, `migrate/migrate/<task>`, `seed/seed/<task>`.
- **Roll back**: the ECS circuit breaker reverts a deployment whose tasks fail the health check. To go back to an older version, run the workflow from that commit (`Run workflow` uses the selected branch or tag).
- **Run migrations by hand**: `tools/deploy/run-ecs-task.sh <cluster> fc-dev-migrate <subnets> <security-group> /fc/dev/api` (values are in `dist/apps/infra/outputs-api.json`).
- **Cost**: about 50 USD a month with everything running (ALB, RDS micro, one Fargate task, public IPv4 addresses). To stop paying, destroy the environment: `cd apps/infra && pnpm exec cdk destroy fc-dev-web fc-dev-api fc-dev-base`. The database keeps a final snapshot. `fc-dev-github` stays.
- **Schema changes** are applied after the new API version is already running, so a migration must keep the previous API version working (add columns before using them, drop them one release later).
