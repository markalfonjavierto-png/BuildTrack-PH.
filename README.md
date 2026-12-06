# BuildTrack PH

**Tagline:** Manage Projects. Track Expenses. Get Paid.

BuildTrack PH is a commercial SaaS web application built for Philippine construction firms, general contractors, civil engineers, subcontractors, and construction suppliers.

## Demonstration Accounts

- **Contractor Demo Workspace** (`Maharlika Builders & Engineering Corp.`):
  - Email: `demo@buildtrack.ph`
  - Password: `Demo@2026!`
- **Platform Super Admin Console**:
  - Email: `admin@buildtrack.ph`
  - Password: `Admin@2026!`

> Newly registered companies start in a completely isolated production workspace with a 7-day free trial.

## Installation Instructions

1. **Prerequisites**: Node.js `v22.14+` and `npm`.
2. **Install dependencies**:
   ```bash
   npm install
   ```
3. **Configure environment variables**:
   Copy `.env.example` to `.env` and set `SESSION_SECRET` (at least 16 characters) for production token signing:
   ```bash
   cp .env.example .env
   ```
4. **Run in development**:
   ```bash
   npm run dev
   ```
   The application runs on `http://localhost:3000`.

## Database Setup Instructions

### Default Runtime Database (Embedded Relational SQL)
On startup, `server.ts` executes `initializeDatabase()` and `seedSystemData()`, automatically creating `./data/buildtrack.db` with all 26 relational tables, foreign keys, unique constraints, and indexes. Automated snapshots are saved to `./backups`.

### Production PostgreSQL Migration
For multi-instance cloud deployments using PostgreSQL 15+, apply the included relational schema migration script:
```bash
psql "$DATABASE_URL" -f docs/schema.postgres.sql
```

## Automated Tests

Run the API & isolation test suite:
```bash
npm test
```

## Deployment Guide

1. **Build the frontend bundle**:
   ```bash
   npm run build
   ```
2. **Start the production server**:
   ```bash
   NODE_ENV=production npm start
   ```
3. **Production Checklist**:
   - Set `NODE_ENV=production` and `PORT=3000` (or platform-assigned port).
   - Provide a strong `SESSION_SECRET` environment secret.
   - Persist `./data`, `./uploads`, and `./backups` on durable storage volumes.
   - Terminate TLS (HTTPS) at your load balancer or reverse proxy (Cloud Run / Nginx).
