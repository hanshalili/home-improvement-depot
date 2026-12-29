# Backups and the site-down warning

## What runs today

**Daily backup.** The Mac makes one encrypted copy of the live customer requests each day. It checks every hour, so a Mac that was asleep, off or offline catches up by itself. Every backup is opened again and every request in it is read before it counts as good. Nothing is deleted automatically.

- Folder: `~/Library/Application Support/Home Improvement Depot Backup` (`backups/`, `backup.log`, and the two private keys in `private/`)
- Install or update: `node scripts/install-daily-backup.mjs <private .local folder> <monitor address>`
- Make one now: `node daily.mjs --now` in that folder
- Stop it: `launchctl bootout gui/$(id -u)/com.homeimprovementdepot.backup`, then delete that `.plist` from `~/Library/LaunchAgents`

**Website monitor.** `monitor/` is a separate small Cloudflare program. Every five minutes it opens the home page and checks the customer request system. After two failed checks in a row it emails the store's alert address, again every six hours while the site stays down, and once when it works again. It also emails when no good backup has been reported for 48 hours. It runs on Cloudflare, so an outage of Cloudflare itself could silence it too.

- Deploy from `monitor/`: `../node_modules/.bin/vite build`, then `../node_modules/.bin/cf deploy --prebuilt --provision=false --secrets-file <private secrets file>` (`ALERT_FROM`, `ALERT_TO`, `BACKUP_REPORT_TOKEN`). This never touches the website.
- Rehearse an outage: build with `MONITOR_SITE=https://thehomeimprovementdepot.com/pretend-outage` and `MONITOR_SUBJECT_PREFIX="TEST, please ignore: "`, wait ten minutes, then build and deploy again without them.

**Restore rehearsal, 2026-12-28.** A backup made by the scheduled job was restored to a new file and the website was started on it. Owner sign-in worked and the dashboard listed all 3 live requests. The live database was not changed. The down and working-again emails were also tested with a pretend outage, and both arrived. Cloudflare also keeps its own 30-day history of the live database.

---

# Encrypted off-site database backups

The application can create a consistent online SQLite snapshot, encrypt the entire snapshot locally, and upload only the encrypted file to a private S3-compatible bucket. Cloudflare R2 is the prepared configuration. The uploader never deletes remote objects or configures retention automatically.

## Configuration

All values belong in the hosting secret/environment configuration, not source control. The feature stays inactive unless the enable flag is exactly `true` and every required setting is present.

| Variable | Purpose |
|---|---|
| `BACKUP_CLOUD_ENABLED` | Explicit opt-in; set `true` only after the owner approves the destination and setup |
| `BACKUP_S3_ENDPOINT` | HTTPS S3-compatible endpoint; for R2, `https://<account-id>.r2.cloudflarestorage.com` |
| `BACKUP_S3_REGION` | `auto` for R2; use the storage provider's region for other services |
| `BACKUP_S3_BUCKET` | Existing private backup bucket |
| `BACKUP_S3_ACCESS_KEY_ID` | Bucket-scoped access key ID |
| `BACKUP_S3_SECRET_ACCESS_KEY` | Matching bucket access secret |
| `BACKUP_S3_PREFIX` | Optional object prefix; defaults to `hidepot` |
| `BACKUP_ENCRYPTION_KEY` | A separately generated 64-character hexadecimal backup key |
| `DATA_ENCRYPTION_KEY` | The existing application key used by the stored customer inquiry payloads |
| `DATABASE_PATH` | The real persistent application database path |

R2 uses the normal AWS SDK for JavaScript v3 with its account endpoint, credentials, and region `auto`. [Cloudflare SDK configuration guide](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/).

The two encryption keys must be different. Preserve both in a separate protected secret store with the deployment configuration. Neither key is uploaded with a backup or included in object metadata. Encoding a key is not a backup of it; retain the original secret values. Losing either required key can prevent recovery.

Keep the bucket private, scope its access credentials to this backup bucket with the minimum permissions required, and do not enable a public bucket URL. Use a distinct operator credential for downloading/recovery when the provider allows it. The code rejects insecure endpoint URLs and embedded URL credentials.

## Operation and scheduling

From the workspace:

```sh
node --import tsx scripts/backup-cloud.ts
```

The helper `backupCloud()` returns `{ configured, uploaded, key, bytes }`. With disabled or incomplete settings it returns `configured: false`, does not open a storage client, does not create a snapshot, and sends no network request. Invalid complete configuration fails with a safe operator-facing error. Once explicitly enabled and configured, the CLI or the disk-attached operations worker performs the upload.

Schedule backups from the same service or attached worker that can read the persistent SQLite disk. An unrelated cron container cannot back up a disk it cannot access. Root deployment wiring supplies the recurring schedule; the helper itself performs one backup per call. Monitor the operations status and worker exit/results so a failed backup is noticed. Upload failure leaves the application database intact and removes temporary snapshots.

Snapshots use SQLite's online backup API, so committed WAL records are included without copying an inconsistent live file. A private temporary directory has mode `0700`; plaintext snapshot, encrypted snapshot, and restored files have mode `0600`. Temporary snapshots are removed after success or failure. Encryption streams through Node's established AES-256-GCM implementation, and object upload uses a file stream with a known content length rather than loading the entire database into memory. Upload requests have a ten-minute timeout. Allow temporary disk space for both the snapshot and encrypted file. Single-object uploads are implemented; plan multipart support before approaching the storage provider's single-upload size limit.

Object names include the UTC date/time and a random UUID, for example:

```text
hidepot/2026-12-27/hidepot-2026-12-27T12-00-00-000Z-<uuid>.hidbackup
```

The format is versioned: eight-byte `HIDBKP01` magic/version header, 12-byte IV, 16-byte authentication tag, then encrypted SQLite content. Header and IV are authenticated as additional data. This format contains no plaintext database content or secret key material. A complete authenticated file is required for restoration.

## Retention

**Proposed policy: 30 days of daily backups, subject to the owner's approval.** No deletion or lifecycle change is performed by this application. After the owner confirms retention and any preservation requirements, configure a bucket lifecycle rule scoped only to the backup prefix. A rule can expire old objects automatically; review existing rules before applying a replacement configuration. [Cloudflare object lifecycle documentation](https://developers.cloudflare.com/r2/buckets/object-lifecycles/).

Until a lifecycle rule is intentionally configured, backups remain in the bucket according to its existing policy. Independently retain a known-good recovery point before migrations or other significant changes.

## Restore into a new file

1. Download the selected encrypted object using the storage provider's authenticated interface. Preserve it unchanged.
2. Supply the matching `BACKUP_ENCRYPTION_KEY` and `DATA_ENCRYPTION_KEY` through the local environment or protected host secret configuration. Keys are not accepted as CLI arguments, keeping them out of process listings and shell command history.
3. Choose an explicit new destination, separate from the active database:

```sh
node --import tsx scripts/restore-backup.ts \
  /private/tmp/downloaded-backup.hidbackup \
  /private/tmp/hidepot-recovery/verified.db
```

The command decrypts inside a private temporary directory. It validates authenticated encryption, runs SQLite `integrity_check`, and verifies that every stored inquiry payload can be decrypted with the application data key. Only after those checks pass does it atomically publish the new destination. It refuses to overwrite an existing file, including a destination created during verification, and refuses the configured live database path. Authentication or validation failure removes the private temporary file and publishes no restore.

The result reports the new destination, recovered inquiry count, and `integrity: "ok"`. For an empty database there are no inquiry payloads against which to verify the application key; retain the original key regardless.

4. Open the restored copy in a separate local rehearsal and verify owner sign-in, a known inquiry, selected products, notifications, and any payment records. Do not point a production worker at the rehearsal copy or enable email/cloud backup/payment side effects during this check.
5. Replacing the real production database is a separate planned recovery operation: stop writes and workers, preserve the current database, restore the matching secrets, switch to the verified file, and verify the public service before reopening traffic. This command deliberately does not perform that replacement.

The database backup does not include repository files, source catalog JSON, or media assets. Preserve a versioned application/deployment artifact and the recovered media alongside the separate secret-store recovery procedure.

## Verification completed

All 11 focused tests pass using real temporary SQLite databases, injected upload handlers, and a stubbed S3 transport; they make no storage network requests. They cover committed WAL data, point-in-time consistency, encrypted round-trip restoration, both-key requirements, modified/truncated/invalid content rejection, refusal to overwrite live/existing files, private file permissions and cleanup, unique object keys, disabled configuration, safe upload errors, and the encrypted SDK upload boundary.

Live R2 authentication/upload/download, provider lifecycle configuration, recurring production scheduling, alerting, and a full recovery on the chosen host still require a configured account and deployment rehearsal. No remote backup was created or deleted during implementation.
