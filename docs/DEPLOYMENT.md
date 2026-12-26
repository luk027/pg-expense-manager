# Deployment

Deploy the API before the app. An app build from this version doesn't work with the 1.0 API.

## 1. Database

```bash
cd apps/api
npm run db:migrate      # applies pending migrations to DATABASE_URL in .env
```

Migrations only add to the schema so far, so the running API keeps working while you deploy.

## 2. API

```bash
cd apps/api
npx wrangler secret put DATABASE_URL     # first time only
npm test && npm run build                # build is a dry run
npm run deploy                           # production: pg-expense-manager-api
npm run deploy:staging                   # staging: pg-expense-manager-api-staging
curl https://<your-worker>/api/health    # expect "version":"2.0.0","database":"ok"
```

Use Neon's **pooled** connection string (its host contains `-pooler`).

Password hashing takes noticeable CPU time. If sign-in fails with error 1102 on the Workers free plan, the Worker has hit the plan's CPU limit and needs the paid plan.

## 3. App

```bash
cd apps/mobile
npx eas-cli@latest build --platform android --profile preview      # APK for testing
npx eas-cli@latest build --platform all --profile production       # stores
```

Run EAS from `apps/mobile`. `eas.json` sets the API address for each profile. The `development` profile uses a local network address that you need to change to your own computer's.

This version adds native modules, so it needs a new build. An over-the-air update is not enough.

## 4. APK downloads on GitHub

Pushing a version tag builds the app and publishes the APK on the [releases page](https://github.com/luk027/pg-expense-manager/releases). The tag decides the channel:

| Tag | Channel | For |
|---|---|---|
| `v1.1.0-dev.1` | Development | Trying unfinished work |
| `v1.1.0-beta.1` | Beta | Testing with roommates before a release |
| `v1.1.0` | Stable | Everyone. Shown as "Latest" |

```bash
git tag v1.1.0-beta.1
git push origin v1.1.0-beta.1
```

The latest stable APK is always at <https://github.com/luk027/pg-expense-manager/releases/latest/download/pg-expense-manager.apk>.

**Set up once:** create an access token at <https://expo.dev/settings/access-tokens>, then add it to the repository under Settings > Secrets and variables > Actions as `EXPO_TOKEN`.

- The repository is public, so anyone can download these APKs.
- All channels use the live API and database, and install over each other. There is one app on the phone at a time.
- Each release uses one EAS build from the Expo plan.
- The tests run first. If they fail, nothing is published.

## Settings

| Where | Name | Purpose |
|---|---|---|
| API secret or `.env` | `DATABASE_URL` | Neon connection string |
| API `.env` | `PORT` | Local port, 8787 by default |
| App `.env` or `eas.json` | `EXPO_PUBLIC_API_URL` | API address. Public, so never put secrets in it |
