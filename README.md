# action-coudflare-dns

A modern GitHub Action that creates or updates (upserts) a Cloudflare DNS record. It filters by both record **type** and **name**, correctly handles Cloudflare's API response shapes, and exposes outputs using supported GitHub Actions APIs.

## Usage

```yaml
- name: Update Cloudflare DNS
  uses: fobozdev/action-coudflare-dns@v1
  with:
    type: 'A'
    name: ${{ vars.PROJECT_DOMAIN_NAME }}
    content: ${{ vars.DEPLOYMENT_TARGET }}
    ttl: '1'
    proxied: 'false'
    token: ${{ secrets.CLOUDFLARE_TOKEN }}
    zone: ${{ secrets.CLOUDFLARE_ZONE_ID }}
```

## Inputs

| Input     | Required | Default | Description |
|-----------|----------|---------|-------------|
| `type`    | ✅ yes   |         | DNS record type (`A`, `AAAA`, `CNAME`, `TXT`, etc.) |
| `name`    | ✅ yes   |         | DNS record name (e.g. `example.com` or `sub.example.com`) |
| `content` | ✅ yes   |         | DNS record content (e.g. IP address or target hostname) |
| `ttl`     | no       | `1`     | Time to live in seconds (`1` = automatic) |
| `proxied` | no       | `false` | Whether the record is proxied through Cloudflare |
| `token`   | ✅ yes   |         | Cloudflare API token with DNS edit permissions |
| `zone`    | ✅ yes   |         | Cloudflare Zone ID |

## Outputs

| Output      | Description |
|-------------|-------------|
| `record_id` | The ID of the created or updated DNS record |
| `name`      | The name of the created or updated DNS record |

## Example with outputs

```yaml
- name: Update Cloudflare DNS
  id: dns
  uses: fobozdev/action-coudflare-dns@v1
  with:
    type: 'A'
    name: 'example.com'
    content: '1.2.3.4'
    ttl: '1'
    proxied: 'false'
    token: ${{ secrets.CLOUDFLARE_TOKEN }}
    zone: ${{ secrets.CLOUDFLARE_ZONE_ID }}

- name: Print DNS record ID
  run: echo "Record ID: ${{ steps.dns.outputs.record_id }}"
```

## Behaviour

- **0 matches** → creates a new DNS record (`POST`)
- **1 match** → updates the existing record (`PUT`)
- **>1 matches** → fails with a clear error message

## Required Cloudflare API token permissions

The API token must have the **Zone / DNS / Edit** permission for the target zone.
