# Backup and recovery

## Multiple companies

Settings downloads and JSON restores cover only the unlocked company. Credentials and sessions stay separate. For full host recovery preserve the original database and its sibling .private directory including access.sqlite and all UUID-named databases. Stop the app and all writers before an offline directory backup. Store the catalog securely and invalidate old sessions by clearing only the Session table in the offline restored access.sqlite before restarting. Retain each original filename and directory mapping. Never restore one company's raw file over another's.

The daily example below covers the original database. Schedule equivalent SQLite snapshots for each .private/*.db and the catalog with distinct output paths, or perform a complete offline backup. Apply migrations to every financial database with that file's absolute DATABASE_URL, never to access.sqlite.

## From Settings

Select Data & Backup. Download JSON for in-app restore and SQLite Database File for a database snapshot. JSON includes settings, logo, change history, sequences and deleted entries. Keep files encrypted and restrict access. Excel reports cannot restore a database.

To restore, arrange a maintenance window, download a current snapshot, choose a trusted JSON backup, review the counts and confirm Replace All Data. The application validates the backup, writes the pre-restore JSON under backups/, replaces data and checks relationships, counts and SQLite integrity before committing. A safety write failure aborts the restore. A successful restore replaces changes since the chosen backup, including sequence progress. Review Settings, Change History, dashboard and sample ledgers. The JSON request limit is 25 MiB. Use a SQLite snapshot for larger datasets.

## Scheduled snapshots

Install sqlite3 on the host. Create /var/backups/abyte-ledger owned by the service user with mode 0700. Save this script as /usr/local/bin/abyte-backup, owned by root and executable by the service user. Adjust the path for your deployment.

```sh
#!/bin/sh
set -eu
umask 077
src=/var/lib/abyte-ledger/data/abyte-ledger.db
test -s "$src"
dest=/var/backups/abyte-ledger/abyte-ledger-database-$(date +%F-%H%M%S).db
test ! -e "$dest"
sqlite3 -readonly "$src" ".timeout 10000" ".backup '$dest.partial'"
test "$(sqlite3 -readonly "$dest.partial" 'PRAGMA integrity_check')" = ok
test -z "$(sqlite3 -readonly "$dest.partial" 'PRAGMA foreign_key_check')"
mv "$dest.partial" "$dest"
```

Use the service user's crontab with `15 2 * * * /usr/local/bin/abyte-backup` for 02:15 server time. Monitor exit status, space and backup age. Keep daily and weekly generations, replicate encrypted copies to separate storage, and periodically rehearse restoration on an isolated host. The app uses VACUUM INTO and the script uses the [SQLite online backup mechanism](https://www.sqlite.org/backup.html).

## Raw SQLite maintenance restore

1. Restrict access. Stop systemd, all development processes, scheduled jobs, Studio and any open database tools. Verify no handles are open. Never replace a live database.
2. Preserve the complete old data directory in a separate protected recovery location including any WAL, SHM or journal files. [SQLite WAL files](https://www.sqlite.org/wal.html) may contain committed data.
3. Check the trusted snapshot with sqlite3 -readonly and PRAGMA integrity_check and PRAGMA foreign_key_check. Expect ok and no violations. Check migration compatibility.
4. Prepare a clean data directory with the correct owner and mode 0700. Place only the verified standalone snapshot there as abyte-ledger.db with mode 0600. Never mix previous sidecar files into the new directory.
5. Apply pending reviewed migrations with the intended DATABASE_URL. Start one process. Check health, counts, most recent entries, opening and closing figures. If verification fails stop access again and restore the preserved directory with its original application version. Re-enable backups and access after verification.
