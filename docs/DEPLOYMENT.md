# Private Ubuntu VPS deployment

This guide is for future use. No deployment is required for localhost.

## Prepare

1. Use Ubuntu LTS with a persistent local disk, Node 24 LTS, npm, SQLite CLI, systemd and Nginx. Allow SSH only from the management network. Use a VPN or a restricted LAN. Configure the cloud firewall and host firewall to allow HTTPS only from approved private addresses. Deny inbound port 3000 and direct public traffic including IPv6. Keep a working management path when changing firewall rules.
2. Create an unprivileged service user named abyte. Install a reviewed release under /opt/abyte-ledger. Create /var/lib/abyte-ledger/data and /opt/abyte-ledger/backups with mode 0700 owned by abyte. Retain both across upgrades. Grant the service write access to .next/cache if used. Keep application source read-only at runtime. Do not mount SQLite on shared or ephemeral storage.
3. Create /etc/abyte-ledger.env with protected permissions. Use the same absolute database URL for Prisma CLI and Next. Do not copy local .env or database files into the release.

```ini
DATABASE_URL=file:/var/lib/abyte-ledger/data/abyte-ledger.db
NODE_ENV=production
NEXT_TELEMETRY_DISABLED=1
```

4. In the new release, run npm ci --include=dev and npm run db:generate on Linux. Build with npm run build. Before upgrades take a verified [backup](BACKUP.md) and stop the old service. Set DATABASE_URL as above in the migration shell and run npm run db:deploy as the service user. Check the reported path. Do not use migrate dev in production.

## One systemd instance

Save as /etc/systemd/system/abyte-ledger.service. Adjust the node executable to match the system installation.

```ini
[Unit]
Description=Abyte Ledger
After=network.target

[Service]
Type=simple
User=abyte
Group=abyte
WorkingDirectory=/opt/abyte-ledger
EnvironmentFile=/etc/abyte-ledger.env
ExecStart=/usr/bin/node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000
Restart=on-failure
RestartSec=5
UMask=0077
PrivateTmp=true
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

Run systemctl daemon-reload and systemctl enable --now abyte-ledger. Check systemctl status abyte-ledger and curl -fsS http://127.0.0.1:3000/api/health locally. Verify connected, WAL and foreignKeys true.

## Nginx on the VPN

Replace all example values. Use a certificate trusted by client devices and configure renewal. Bind to the private interface. Apply [Nginx access rules](https://nginx.org/en/docs/http/ngx_http_access_module.html) to every path. Disable unintended default proxies and public listeners. Never serve the project directory as a document root.

```nginx
server {
    listen 10.8.0.1:443 ssl;
    server_name ledger.internal.example;
    ssl_certificate /etc/nginx/tls/ledger.crt;
    ssl_certificate_key /etc/nginx/tls/ledger.key;
    allow 10.8.0.0/24;
    deny all;
    client_max_body_size 26m;
    access_log off;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 150s;
        proxy_buffering off;
    }
}
```

Validate with nginx -t before reloading. From an approved device check HTTPS, navigation, exports and health. Verify denied access from an unapproved network including API and backup paths. Anyone allowed through can create a company. Existing ledgers require a company password. Keep the Prisma CLI and migration files installed for creation. Back up and migrate each company database separately before upgrading. Keep the allowlist narrow. Configure daily snapshots, disk monitoring and recovery drills. If an upgrade fails, stop the service and roll back both the release and its matching verified database using the maintenance procedure.
