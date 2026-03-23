import {
  CloudflareDNSRecord,
  CloudflareListResponse,
  CloudflareRecordResponse,
  DNSRecordInput,
  UpsertResult,
} from './types';

const CF_API_BASE = 'https://api.cloudflare.com/client/v4';

function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

/**
 * Fetch matching DNS records for a given type and name within a zone.
 * Returns an array (may be empty).
 */
export async function findMatchingRecords(
  zoneId: string,
  token: string,
  type: string,
  name: string,
): Promise<CloudflareDNSRecord[]> {
  const url = `${CF_API_BASE}/zones/${zoneId}/dns_records?type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}`;

  const response = await fetch(url, {
    headers: authHeaders(token),
  });

  const data = (await response.json()) as CloudflareListResponse;

  if (!response.ok || !data.success) {
    const msg = data.errors?.[0]?.message ?? `Cloudflare API error (${response.status})`;
    throw new Error(`Failed to list DNS records: ${msg}`);
  }

  if (!Array.isArray(data.result)) {
    throw new Error('Malformed Cloudflare API response: expected result to be an array');
  }

  return data.result;
}

/**
 * Create or update a DNS record in the given zone.
 * Looks up existing records first and acts accordingly:
 * - 0 matches  → POST (create)
 * - 1 match    → PUT  (update)
 * - >1 matches → throws an error
 */
export async function upsertRecord(
  input: DNSRecordInput,
  zoneId: string,
  token: string,
): Promise<UpsertResult> {
  const matches = await findMatchingRecords(zoneId, token, input.type, input.name);

  if (matches.length > 1) {
    throw new Error(
      `Expected at most one ${input.type} record for "${input.name}", found ${matches.length}. ` +
        'Please remove duplicate records and try again.',
    );
  }

  const isUpdate = matches.length === 1;
  const method = isUpdate ? 'PUT' : 'POST';
  const suffix = isUpdate ? `/${matches[0].id}` : '';
  const url = `${CF_API_BASE}/zones/${zoneId}/dns_records${suffix}`;

  const response = await fetch(url, {
    method,
    headers: authHeaders(token),
    body: JSON.stringify(input),
  });

  const data = (await response.json()) as CloudflareRecordResponse;

  if (!response.ok || !data.success) {
    const msg = data.errors?.[0]?.message ?? `Cloudflare API error (${response.status})`;
    const action = isUpdate ? 'update' : 'create';
    throw new Error(`Failed to ${action} DNS record: ${msg}`);
  }

  if (!data.result?.id || !data.result?.name) {
    throw new Error(
      'Malformed Cloudflare API response: missing result.id or result.name in create/update response',
    );
  }

  return {
    recordId: data.result.id,
    name: data.result.name,
  };
}
