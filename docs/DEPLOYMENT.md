# Deployment recipe

The owner presentation is running locally. The Docker recipe below is prepared but has not been executed against a production host.

## Hosting requirements

Use one application instance with a persistent SQLite volume and a trusted HTTPS reverse proxy. Configure the proxy to replace client-supplied forwarding headers before setting `TRUST_PROXY=true`. An ephemeral serverless disk or separate databases per replica will lose or split customer records. Use PostgreSQL before scaling to multiple writers.

Prepare a private, ignored `.env.production` file from `.env.example`. Set the exact HTTPS `APP_ORIGIN`, the same public `SITE_URL`, a strong owner password, a randomly generated 64-character hex `DATA_ENCRYPTION_KEY`, and `DATABASE_PATH=/app/storage/hidepot.db`. Set both `DOMAIN_VERIFIED=true` and `INDEX_SITE=true` only when the owner approves the final content and production domain. Retain the encryption key separately from database backups.

## Container initialization

```sh
docker build -t hidepot-preview .
docker volume create hidepot-storage
docker run --rm --env-file .env.production \
  -e SETUP_CREDENTIALS_PATH=/app/storage/admin-credentials.txt \
  -v hidepot-storage:/app/storage \
  hidepot-preview node operations/setup-admin.mjs
docker run -d --name hidepot --env-file .env.production \
  -p 127.0.0.1:3000:3000 \
  -v hidepot-storage:/app/storage \
  hidepot-preview
```

The image runs as a nonroot user. Named-volume storage and the Next image cache have writable ownership. Administrative operation scripts are bundled at image-build time, so the runner needs neither TypeScript nor the development toolchain. Set `SETUP_ENV_PATH=/app/storage/.env.setup` only if you intentionally want setup to write a private configuration copy on the volume; normal production configuration stays runtime-injected.

Put the public reverse proxy in front of the loopback-bound port. Use `/api/health` for readiness; it checks database access and encryption-key configuration without exposing operational details. Verify owner sign-in and one fictional inquiry through the public HTTPS origin before opening customer traffic.

## Notifications and backups

For the prepared Render Blueprint, set `SCHEDULED_JOBS_ENABLED=true`. The parent service runs the notification queue every minute and an enabled cloud backup daily in the same disk-attached container. A separate Render cron job cannot access this SQLite disk. The worker retries a failed cloud backup after an hour. The following commands remain available for manual operation:

```sh
docker exec hidepot node operations/process-outbox.mjs --deliver
docker exec -e BACKUP_DIR=/app/storage/backups hidepot node operations/backup-db.mjs
```

For encrypted off-site backup use `node operations/backup-cloud.cjs`; restore a downloaded object to a new file with `node operations/restore-backup.cjs <source> <new-destination>`. Both backup and application encryption keys are required. See [BACKUPS.md](BACKUPS.md). Copy local-only backups to a separate protected destination and rehearse restoration with the matching encryption key. A backup on the same volume alone does not protect against volume loss. Without `--deliver`, the notification worker performs no delivery. The application shows pending delivery accurately, and a failed notification never discards the saved inquiry.

Before release, verify the real host's TLS/proxy behavior, staff access, media permissions, catalog associations, privacy/retention policy, notification retries, backup restoration, and uptime monitoring. See [validation evidence](VALIDATION.md) for the exact checks completed locally.

## Render launch

The prepared [render.yaml](../render.yaml) uses a paid single Docker instance and 1 GB disk. It has not been deployed. Complete the [owner launch proposal](LAUNCH-PLAN.md) and confirm current charges first. Set the exact HTTPS origin and verify a single-IP header that the host actually replaces; never assume an arbitrary forwarded header is trusted.

Before migration, make an online SQLite snapshot and retain the current image, data key and runtime settings. Migrations add tables/columns transactionally and preserve existing inquiry IDs. Stop writers before restoring a verified snapshot, and keep the failed database separately. A rollback to an old image against a newly migrated database must be validated before use; restoring a previous snapshot discards later writes, so reconcile those before reopening traffic. A disk-attached single instance has a restart window; do not promise zero downtime.
