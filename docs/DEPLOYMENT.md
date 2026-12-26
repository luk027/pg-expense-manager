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

## Settings

| Where | Name | Purpose |
|---|---|---|
| API secret or `.env` | `DATABASE_URL` | Neon connection string |
| API `.env` | `PORT` | Local port, 8787 by default |
| App `.env` or `eas.json` | `EXPO_PUBLIC_API_URL` | API address. Public, so never put secrets in it |
