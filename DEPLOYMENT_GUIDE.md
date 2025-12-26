# Cavya-Miloq Deployment Guide

## Table of Contents
1. [Authentication Overview](#authentication-overview)
2. [Environment Variables Reference](#environment-variables-reference)
3. [Pre-Deployment Checklist](#pre-deployment-checklist)
4. [Step 1: Deploy Miloq Backend to Railway](#step-1-deploy-miloq-backend-to-railway)
5. [Step 2: Deploy Miloq Frontend to Railway](#step-2-deploy-miloq-frontend-to-railway)
6. [Step 3: Deploy Cavya to Vercel](#step-3-deploy-cavya-to-vercel)
7. [Step 4: Post-Deployment Configuration](#step-4-post-deployment-configuration)
8. [Step 5: Verification & Testing](#step-5-verification--testing)
9. [Troubleshooting](#troubleshooting)

---

## Authentication Overview

### How Authentication Works

```
┌─────────────────────────────────────────────────────────────────┐
│                     AUTHENTICATION FLOW                         │
└─────────────────────────────────────────────────────────────────┘

1. User logs into Cavya (Vercel)
   └─> Supabase Auth creates session
   └─> Session stored in HTTP-only cookies
   └─> User redirected to dashboard

2. User clicks "Miloq QA" in Cavya sidebar
   └─> Cavya server component extracts access_token from cookies
   └─> Token synced to localStorage (key: "supabase-token")
   └─> iframe loads Miloq at /miloq-app

3. Miloq Frontend (Railway) loads inside iframe
   └─> Detects "supabase-token" in localStorage
   └─> Uses token for all API requests to Miloq Backend
   └─> Sets Authorization: Bearer {supabase-token}

4. Miloq Backend (Railway) receives request
   └─> JwtAuthGuard validates token with Supabase SDK
   └─> If token valid: proceeds
   └─> If user doesn't exist: auto-creates user (JIT provisioning)
   └─> If token invalid: returns 401
```

### Key Components

**Cavya's Supabase** (Primary Auth Source)
- **URL:** `https://iogrexubiooacjjjsyfo.supabase.co`
- **Purpose:** User authentication, credits, user_meta
- **Used by:** Cavya (main auth), Miloq Backend (token validation)

**Miloq's Supabase** (File Storage)
- **URL:** `https://zihbardprhkoylkdxgob.supabase.co`
- **Purpose:** File storage only (XLIFF, term lists, etc.)
- **Used by:** Miloq Backend, Miloq Frontend (file uploads)

---

## Environment Variables Reference

### Cavya (.env.local for Vercel)

```bash
# ===== CORE AUTHENTICATION (Cavya's Supabase) =====
NEXT_PUBLIC_SUPABASE_URL=https://iogrexubiooacjjjsyfo.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
NEXT_PUBLIC_SUPABASE_SERVICE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# ===== AI API KEYS =====
ANTHROPIC_API_KEY=sk-ant-api03-xxx
NEXT_PUBLIC_OPENAI_API_KEY=sk-proj-xxx
GEMINI_API_KEY=AIzaSyDxxx

# ===== STRIPE (PAYMENTS) =====
STRIPE_SECRET_KEY=sk_test_xxx
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_xxx
STRIPE_WEBHOOK_SECRET=whsec_xxx

# ===== EMAIL (SENDGRID) =====
SENDGRID_API_KEY=SG.xxx
SENDGRID_FROM_EMAIL=support@cavya.ai

# ===== MILOQ INTEGRATION =====
# IMPORTANT: This should be your Miloq Frontend URL on Railway
NEXT_PUBLIC_MILOQ_FRONTEND_URL=https://your-miloq-frontend.up.railway.app

# ===== SITE URL =====
# For local: http://localhost:3000
# For production: https://your-cavya-domain.vercel.app
NEXT_PUBLIC_SITE_URL=https://your-cavya-domain.vercel.app
```

### Miloq Backend (.env for Railway)

```bash
# ===== DATABASE (Miloq's Supabase for file storage) =====
DATABASE_URL="postgresql://postgres.zihbardprhkoylkdxgob:xxx@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.zihbardprhkoylkdxgob:xxx@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres"

# ===== JWT (Legacy - for standalone mode) =====
JWT_SECRET="miloq-ai-super-secret-jwt-key"
JWT_EXPIRES_IN="7d"

# ===== SUPABASE FILE STORAGE (Miloq's Supabase) =====
SUPABASE_URL=https://zihbardprhkoylkdxgob.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_BUCKET_NAME=miloq-backend

# ===== CAVYA SUPABASE (For authentication & credits) =====
# CRITICAL: These must match Cavya's Supabase credentials
SUPABASE_AUTH_URL=https://iogrexubiooacjjjsyfo.supabase.co
SUPABASE_AUTH_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_AUTH_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# ===== AI API KEYS =====
CLAUDE_API_KEY=sk-ant-api03-xxx
GEMINI_API_KEY=AIzaSyADVg82xxx

# ===== EMAIL (SENDGRID) =====
SENDGRID_API_KEY=SG.xxx
FROM_EMAIL=support@cavya.ai

# ===== LANGUAGETOOL (OPTIONAL) =====
LANGUAGETOOL_URL=https://languagetool-production-a70c.up.railway.app

# ===== FRONTEND URL (for CORS) =====
# IMPORTANT: Set this to your Miloq Frontend URL on Railway
FRONTEND_URL=https://your-miloq-frontend.up.railway.app

# ===== APPLICATION =====
PORT=3000
NODE_ENV=production
```

### Miloq Frontend (.env for Railway)

```bash
# ===== BACKEND API URL =====
# IMPORTANT: This should be your Miloq Backend URL on Railway
VITE_API_BASE_URL=https://your-miloq-backend.up.railway.app

# ===== SUPABASE FILE STORAGE (Miloq's Supabase) =====
# Used for file uploads only
VITE_SUPABASE_URL=https://zihbardprhkoylkdxgob.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

---

## Pre-Deployment Checklist

### 1. Database Migration (Cavya's Supabase)

**Run the free analyses migration:**

1. Open Cavya's Supabase dashboard: https://supabase.com/dashboard/project/iogrexubiooacjjjsyfo
2. Go to **SQL Editor**
3. Copy and paste the contents of `/cavya/supabase/migrations/20251224_add_free_miloq_analyses.sql`
4. Click **Run**
5. Verify success (should see "Success. No rows returned")

### 2. Verify Miloq Backend Database

**Ensure Miloq's Prisma schema is migrated:**

```bash
cd miloq-backend
npm run prisma:generate
# This will be run automatically on Railway during deployment
```

### 3. Prepare Production Environment Variables

Create a text file with all production URLs (you'll fill these in as you deploy):

```
Miloq Backend Railway URL: ________________
Miloq Frontend Railway URL: ________________
Cavya Vercel URL: ________________
```

---

## Step 1: Deploy Miloq Backend to Railway

### 1.1 Create New Railway Project

1. Go to https://railway.app
2. Click **"New Project"**
3. Choose **"Deploy from GitHub repo"**
4. Authorize Railway to access your GitHub
5. Select your repository
6. Choose the **root directory** or set root path to `/miloq-backend`

### 1.2 Configure Build Settings

Railway should auto-detect NestJS. If not, configure:

**Build Command:**
```bash
npm install && npm run prisma:generate && npm run build
```

**Start Command:**
```bash
npm run start:prod
```

**Root Directory:**
```
miloq-backend
```

### 1.3 Set Environment Variables

Go to **Variables** tab and add ALL variables from the template above:

**CRITICAL VARIABLES (Must be exact):**
- `DATABASE_URL` - Miloq's Supabase database URL
- `DIRECT_URL` - Miloq's Supabase direct URL
- `SUPABASE_AUTH_URL` - Cavya's Supabase URL (for auth)
- `SUPABASE_AUTH_ANON_KEY` - Cavya's Supabase anon key
- `SUPABASE_AUTH_SERVICE_ROLE_KEY` - Cavya's Supabase service role key
- `SUPABASE_URL` - Miloq's Supabase URL (for file storage)
- `SUPABASE_SERVICE_ROLE_KEY` - Miloq's Supabase service role key
- `CLAUDE_API_KEY` - Your Claude API key
- `GEMINI_API_KEY` - Your Gemini API key
- `NODE_ENV=production`
- `PORT=3000`

**To add later (after deploying Miloq Frontend):**
- `FRONTEND_URL` - Will be your Miloq Frontend Railway URL

### 1.4 Deploy

1. Click **"Deploy"**
2. Wait for build to complete (2-3 minutes)
3. Once deployed, copy the **Railway public URL** (e.g., `https://miloq-backend-production.up.railway.app`)
4. **Save this URL** - you'll need it for Miloq Frontend

### 1.5 Verify Deployment

Test the backend API:

```bash
curl https://your-miloq-backend.up.railway.app/health
# Should return: {"status":"ok"}
```

---

## Step 2: Deploy Miloq Frontend to Railway

### 2.1 Create New Railway Project

1. In Railway dashboard, click **"New"** → **"Project"**
2. Choose **"Deploy from GitHub repo"**
3. Select the same repository
4. Set root path to `/miloq-frontend`

### 2.2 Configure Build Settings

**Build Command:**
```bash
npm install && npm run build
```

**Start Command:**
```bash
npm run start
```

**Root Directory:**
```
miloq-frontend
```

### 2.3 Set Environment Variables

**Add these variables:**

```bash
VITE_API_BASE_URL=https://your-miloq-backend.up.railway.app
VITE_SUPABASE_URL=https://zihbardprhkoylkdxgob.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
PORT=8080
```

**Replace:**
- `your-miloq-backend.up.railway.app` with the URL from Step 1.4

### 2.4 Deploy

1. Click **"Deploy"**
2. Wait for build to complete (2-3 minutes)
3. Once deployed, copy the **Railway public URL** (e.g., `https://miloq-frontend-production.up.railway.app`)
4. **Save this URL** - you'll need it for Cavya and Miloq Backend

### 2.5 Update Miloq Backend with Frontend URL

Go back to Miloq Backend Railway project:

1. Go to **Variables** tab
2. Add/Update variable:
   ```bash
   FRONTEND_URL=https://your-miloq-frontend.up.railway.app
   ```
3. Railway will automatically redeploy

### 2.6 Verify Deployment

Open `https://your-miloq-frontend.up.railway.app` in browser:
- Should see Miloq login page
- **Don't test login yet** (standalone mode won't work until Cavya is deployed)

---

## Step 3: Deploy Cavya to Vercel

### 3.1 Prepare for Vercel Deployment

**Install Vercel CLI (optional):**
```bash
npm install -g vercel
```

### 3.2 Deploy via Vercel Dashboard

1. Go to https://vercel.com/dashboard
2. Click **"Add New"** → **"Project"**
3. Import your Git repository
4. **Configure:**
   - Framework Preset: **Next.js**
   - Root Directory: **`cavya`**
   - Build Command: `npm run build`
   - Output Directory: `.next`

### 3.3 Set Environment Variables

In Vercel project settings → **Environment Variables**, add:

```bash
# Supabase Auth (Cavya's Supabase)
NEXT_PUBLIC_SUPABASE_URL=https://iogrexubiooacjjjsyfo.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
NEXT_PUBLIC_SUPABASE_SERVICE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# AI API Keys
ANTHROPIC_API_KEY=sk-ant-api03-xxx
NEXT_PUBLIC_OPENAI_API_KEY=sk-proj-xxx
GEMINI_API_KEY=AIzaSyDxxx

# Stripe
STRIPE_SECRET_KEY=sk_test_xxx
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_xxx
STRIPE_WEBHOOK_SECRET=whsec_xxx

# SendGrid
SENDGRID_API_KEY=SG.xxx
SENDGRID_FROM_EMAIL=support@cavya.ai

# Miloq Integration (CRITICAL!)
NEXT_PUBLIC_MILOQ_FRONTEND_URL=https://your-miloq-frontend.up.railway.app

# Site URL (will be auto-filled after first deployment)
NEXT_PUBLIC_SITE_URL=https://your-cavya-domain.vercel.app
```

**Replace:**
- `your-miloq-frontend.up.railway.app` with the URL from Step 2.4
- `your-cavya-domain.vercel.app` with your Vercel domain (after first deploy)

### 3.4 Deploy

1. Click **"Deploy"**
2. Wait for build to complete (3-5 minutes)
3. Once deployed, Vercel will assign a domain (e.g., `your-project.vercel.app`)
4. **Copy the Vercel URL**

### 3.5 Update NEXT_PUBLIC_SITE_URL

1. Go to Vercel project → **Settings** → **Environment Variables**
2. Update `NEXT_PUBLIC_SITE_URL` to your Vercel domain
3. Redeploy (Vercel → Deployments → Redeploy)

### 3.6 Configure Custom Domain (Optional)

If you have a custom domain (e.g., `cavya.ai`):

1. Vercel project → **Settings** → **Domains**
2. Add your domain
3. Update DNS records as instructed by Vercel
4. Update `NEXT_PUBLIC_SITE_URL` to custom domain

---

## Step 4: Post-Deployment Configuration

### 4.1 Update Stripe Webhook (if using Stripe)

1. Go to https://dashboard.stripe.com/webhooks
2. Create new webhook endpoint: `https://your-cavya-domain.vercel.app/api/webhooks/stripe`
3. Select events: `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`
4. Copy the webhook signing secret
5. Update `STRIPE_WEBHOOK_SECRET` in Vercel environment variables
6. Redeploy Cavya

### 4.2 Configure CORS (if needed)

If you encounter CORS issues, add these to Miloq Backend on Railway:

```bash
CORS_ORIGIN=https://your-cavya-domain.vercel.app,https://your-miloq-frontend.up.railway.app
```

Then update `main.ts` in miloq-backend (should already be configured):

```typescript
app.enableCors({
  origin: process.env.CORS_ORIGIN?.split(',') || '*',
  credentials: true,
});
```

### 4.3 Update Supabase Auth Redirect URLs

1. Go to Cavya's Supabase dashboard
2. **Authentication** → **URL Configuration**
3. Add to **Redirect URLs:**
   - `https://your-cavya-domain.vercel.app/auth/callback`
   - `http://localhost:3000/auth/callback` (for local dev)

---

## Step 5: Verification & Testing

### 5.1 Test Cavya Authentication

1. Open `https://your-cavya-domain.vercel.app`
2. Click **Sign Up** → Create new account
3. Verify email confirmation works
4. Log in successfully
5. Check that you land on dashboard

### 5.2 Test Miloq Integration

1. While logged into Cavya, click **"Miloq QA"** in sidebar
2. Miloq should load inside iframe (no second login)
3. Check browser console for errors
4. Verify "X free analyses remaining" shows in Start Analysis modal

### 5.3 Test Free Analyses Feature

**For a NEW user (created after deployment):**

1. Create a new project in Miloq
2. Upload XLIFF file
3. Click "Start New Analysis"
4. Should see **"10 free analyses remaining"** badge
5. Should NOT deduct credits
6. Run the analysis
7. After completion, check "9 free analyses remaining"

**For an EXISTING user:**

1. Log in with existing account
2. Click "Start New Analysis"
3. Should see **"This analysis will cost 3 credits"**
4. Should NOT see free analyses badge

### 5.4 Test Credit Deduction

**New user after 10 analyses:**

1. Run 10 free analyses
2. On 11th analysis, should see "0 free analyses remaining"
3. Should require 3 credits
4. Should deduct 3 credits on run

**Existing user:**

1. Ensure account has 10+ credits
2. Run analysis
3. Should deduct 3 credits immediately

### 5.5 Verify Database

**Check Cavya's Supabase:**

1. Go to **Table Editor** → `user_meta`
2. Find a new user created after deployment
3. Verify `miloq_free_analyses_remaining = 10` (or less if they've run analyses)
4. Find an old user
5. Verify `miloq_free_analyses_remaining = NULL`

**Check `credit_usage_history`:**

1. Run a QA analysis (either free or paid)
2. Check `credit_usage_history` table
3. Verify new row with `miloq_analysis_id` populated

---

## Troubleshooting

### Issue: Miloq iframe shows blank page

**Cause:** CORS or incorrect `NEXT_PUBLIC_MILOQ_FRONTEND_URL`

**Fix:**
1. Check Cavya's Vercel env: `NEXT_PUBLIC_MILOQ_FRONTEND_URL` is correct
2. Check browser console for CORS errors
3. Verify Miloq Frontend is actually deployed and accessible

### Issue: "Session expired" in Miloq

**Cause:** Supabase token not being passed correctly

**Fix:**
1. Open browser dev tools → Application → Local Storage
2. Check for `supabase-token` key
3. If missing, check Cavya's `/miloq` page implementation
4. Verify `MiloqEmbedWrapper` is syncing token correctly

### Issue: "Insufficient credits" even though user is new

**Cause:** Migration not applied or user created before deployment

**Fix:**
1. Verify migration ran successfully in Cavya's Supabase
2. Check `user_meta` table for the user
3. If `miloq_free_analyses_remaining = NULL`, user was created before migration
4. To fix: manually set to `10` in Supabase dashboard

### Issue: Credits not deducting (or deducting incorrectly)

**Cause:** Miloq Backend not connected to Cavya's Supabase

**Fix:**
1. Check Miloq Backend Railway env variables:
   - `SUPABASE_AUTH_URL` must match Cavya's Supabase URL
   - `SUPABASE_AUTH_SERVICE_ROLE_KEY` must match Cavya's service key
2. Check logs in Railway for credit deduction errors
3. Verify RPC function exists in Cavya's Supabase

### Issue: 401 Unauthorized when accessing Miloq

**Cause:** Token validation failing

**Fix:**
1. Check Miloq Backend logs in Railway
2. Verify `SUPABASE_AUTH_URL` and `SUPABASE_AUTH_ANON_KEY` are correct
3. Test token validation manually:
   ```bash
   curl -H "Authorization: Bearer YOUR_SUPABASE_TOKEN" \
        https://your-miloq-backend.up.railway.app/auth/me
   ```

### Issue: Database connection errors in Miloq Backend

**Cause:** Incorrect `DATABASE_URL` or Prisma not generated

**Fix:**
1. Check Railway logs for Prisma errors
2. Verify `DATABASE_URL` is correct
3. Ensure build command includes `prisma:generate`
4. Manually run: `npm run prisma:generate && npm run build`

### Issue: Vite assets not loading in Miloq Frontend

**Cause:** Incorrect base path or build issues

**Fix:**
1. Check Railway build logs for errors
2. Verify `npm run build` completes successfully
3. Check that `dist/` folder is created
4. Verify start command is `npm run start`

---

## Production URLs Summary

Once deployment is complete, you should have:

```
Cavya (Vercel):           https://your-cavya-domain.vercel.app
Miloq Frontend (Railway): https://your-miloq-frontend.up.railway.app
Miloq Backend (Railway):  https://your-miloq-backend.up.railway.app
```

**Environment variable cross-references:**

- Cavya's `NEXT_PUBLIC_MILOQ_FRONTEND_URL` → Miloq Frontend URL
- Miloq Frontend's `VITE_API_BASE_URL` → Miloq Backend URL
- Miloq Backend's `FRONTEND_URL` → Miloq Frontend URL

---

## Security Checklist

Before going live:

- [ ] All API keys are stored as environment variables (not in code)
- [ ] `NEXT_PUBLIC_SUPABASE_SERVICE_KEY` is NOT exposed to client (only server-side)
- [ ] Stripe webhook secret is configured correctly
- [ ] Supabase RLS (Row Level Security) policies are enabled
- [ ] CORS is configured to only allow your domains
- [ ] Production Supabase database is separate from development
- [ ] All secrets are unique (not shared across environments)

---

## Monitoring & Maintenance

**Railway Monitoring:**
- Check logs regularly for errors
- Set up alerts for deployment failures
- Monitor database connection pool

**Vercel Monitoring:**
- Check Analytics for traffic patterns
- Monitor function execution times
- Set up error alerts in Sentry (optional)

**Supabase Monitoring:**
- Monitor database size and performance
- Check credit usage trends
- Review `credit_usage_history` for anomalies

---

## Support & Contact

If you encounter issues not covered in this guide:

1. Check Railway logs: Railway dashboard → Project → Logs
2. Check Vercel logs: Vercel dashboard → Deployment → Functions
3. Check browser console for frontend errors
4. Check Supabase logs: Supabase dashboard → Logs

---

**Last Updated:** 2025-12-24
**Version:** 1.0
**Status:** Ready for deployment
