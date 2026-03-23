import { findMatchingRecords, upsertRecord } from '../src/client';
import { CloudflareDNSRecord, DNSRecordInput } from '../src/types';

// We mock the global fetch used in client.ts
const mockFetch = jest.fn();
global.fetch = mockFetch;

const ZONE = 'zone-abc-123';
const TOKEN = 'token-xyz-456';

function makeRecord(overrides: Partial<CloudflareDNSRecord> = {}): CloudflareDNSRecord {
  return {
    id: 'record-id-001',
    type: 'A',
    name: 'example.com',
    content: '1.2.3.4',
    ttl: 1,
    proxied: false,
    ...overrides,
  };
}

function mockListResponse(records: CloudflareDNSRecord[], ok = true) {
  mockFetch.mockResolvedValueOnce({
    ok,
    status: ok ? 200 : 400,
    json: async () => ({
      success: ok,
      errors: ok ? [] : [{ code: 1000, message: 'Bad request' }],
      result: records,
    }),
  });
}

function mockWriteResponse(record: CloudflareDNSRecord | null, ok = true, status = 200) {
  mockFetch.mockResolvedValueOnce({
    ok,
    status,
    json: async () => ({
      success: ok,
      errors: ok ? [] : [{ code: 1000, message: 'Write failed' }],
      result: record,
    }),
  });
}

const baseInput: DNSRecordInput = {
  type: 'A',
  name: 'example.com',
  content: '1.2.3.4',
  ttl: 1,
  proxied: false,
};

// ---------------------------------------------------------------------------
// findMatchingRecords
// ---------------------------------------------------------------------------

describe('findMatchingRecords', () => {
  it('returns an empty array when no records match', async () => {
    mockListResponse([]);
    const result = await findMatchingRecords(ZONE, TOKEN, 'A', 'example.com');
    expect(result).toEqual([]);
  });

  it('returns matching records when they exist', async () => {
    const record = makeRecord();
    mockListResponse([record]);
    const result = await findMatchingRecords(ZONE, TOKEN, 'A', 'example.com');
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('record-id-001');
  });

  it('builds the correct URL with encoded type and name', async () => {
    mockListResponse([]);
    await findMatchingRecords(ZONE, TOKEN, 'TXT', 'sub.example.com');
    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).toContain(`/zones/${ZONE}/dns_records`);
    expect(calledUrl).toContain('type=TXT');
    expect(calledUrl).toContain('name=sub.example.com');
  });

  it('throws when the API returns a non-OK status', async () => {
    mockListResponse([], false);
    await expect(findMatchingRecords(ZONE, TOKEN, 'A', 'example.com')).rejects.toThrow(
      'Failed to list DNS records',
    );
  });

  it('throws on malformed response (result is not an array)', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true, errors: [], result: null }),
    });
    await expect(findMatchingRecords(ZONE, TOKEN, 'A', 'example.com')).rejects.toThrow(
      'Malformed Cloudflare API response',
    );
  });
});

// ---------------------------------------------------------------------------
// upsertRecord – create path (0 matches)
// ---------------------------------------------------------------------------

describe('upsertRecord – create path', () => {
  it('POSTs when no matching record exists', async () => {
    const newRecord = makeRecord({ id: 'new-record-id' });
    mockListResponse([]);
    mockWriteResponse(newRecord);

    const result = await upsertRecord(baseInput, ZONE, TOKEN);

    const [, listOptions] = mockFetch.mock.calls[0];
    expect(listOptions.method).toBeUndefined(); // GET has no explicit method

    const [writeUrl, writeOptions] = mockFetch.mock.calls[1];
    expect(writeUrl).not.toContain('/new-record-id');
    expect(writeOptions.method).toBe('POST');
    expect(result.recordId).toBe('new-record-id');
    expect(result.name).toBe('example.com');
  });

  it('returns correct recordId and name after creation', async () => {
    mockListResponse([]);
    mockWriteResponse(makeRecord({ id: 'created-id', name: 'created.example.com' }));

    const result = await upsertRecord(
      { ...baseInput, name: 'created.example.com' },
      ZONE,
      TOKEN,
    );
    expect(result.recordId).toBe('created-id');
    expect(result.name).toBe('created.example.com');
  });
});

// ---------------------------------------------------------------------------
// upsertRecord – update path (1 match)
// ---------------------------------------------------------------------------

describe('upsertRecord – update path', () => {
  it('PUTs with the existing record ID when exactly one match exists', async () => {
    const existing = makeRecord({ id: 'existing-record-id' });
    mockListResponse([existing]);
    mockWriteResponse({ ...existing, content: '5.6.7.8' });

    const result = await upsertRecord({ ...baseInput, content: '5.6.7.8' }, ZONE, TOKEN);

    const [writeUrl, writeOptions] = mockFetch.mock.calls[1];
    expect(writeUrl).toContain('/existing-record-id');
    expect(writeOptions.method).toBe('PUT');
    expect(result.recordId).toBe('existing-record-id');
  });

  it('sends the correct body in the update request', async () => {
    const existing = makeRecord({ id: 'rec-id' });
    mockListResponse([existing]);
    mockWriteResponse(existing);

    await upsertRecord(baseInput, ZONE, TOKEN);

    const [, writeOptions] = mockFetch.mock.calls[1];
    const body = JSON.parse(writeOptions.body as string);
    expect(body.type).toBe('A');
    expect(body.name).toBe('example.com');
    expect(body.content).toBe('1.2.3.4');
    expect(body.ttl).toBe(1);
    expect(body.proxied).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// upsertRecord – duplicate match failure (>1 matches)
// ---------------------------------------------------------------------------

describe('upsertRecord – duplicate match failure', () => {
  it('throws when more than one matching record exists', async () => {
    mockListResponse([makeRecord({ id: 'id-1' }), makeRecord({ id: 'id-2' })]);

    await expect(upsertRecord(baseInput, ZONE, TOKEN)).rejects.toThrow(
      'Expected at most one A record for "example.com", found 2',
    );
  });

  it('does not make a write request when duplicates are found', async () => {
    mockListResponse([makeRecord({ id: 'id-1' }), makeRecord({ id: 'id-2' })]);

    await expect(upsertRecord(baseInput, ZONE, TOKEN)).rejects.toThrow();
    expect(mockFetch).toHaveBeenCalledTimes(1); // only the list call
  });
});

// ---------------------------------------------------------------------------
// upsertRecord – Cloudflare API error handling
// ---------------------------------------------------------------------------

describe('upsertRecord – API error handling', () => {
  it('throws on list API failure', async () => {
    mockListResponse([], false);
    await expect(upsertRecord(baseInput, ZONE, TOKEN)).rejects.toThrow(
      'Failed to list DNS records',
    );
  });

  it('throws on create API failure', async () => {
    mockListResponse([]);
    mockWriteResponse(null, false, 400);
    await expect(upsertRecord(baseInput, ZONE, TOKEN)).rejects.toThrow(
      'Failed to create DNS record',
    );
  });

  it('throws on update API failure', async () => {
    mockListResponse([makeRecord()]);
    mockWriteResponse(null, false, 400);
    await expect(upsertRecord(baseInput, ZONE, TOKEN)).rejects.toThrow(
      'Failed to update DNS record',
    );
  });

  it('throws on malformed create/update response missing result.id', async () => {
    mockListResponse([]);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true, errors: [], result: { name: 'example.com' } }),
    });
    await expect(upsertRecord(baseInput, ZONE, TOKEN)).rejects.toThrow(
      'Malformed Cloudflare API response',
    );
  });

  it('throws on malformed create/update response missing result.name', async () => {
    mockListResponse([]);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true, errors: [], result: { id: 'some-id' } }),
    });
    await expect(upsertRecord(baseInput, ZONE, TOKEN)).rejects.toThrow(
      'Malformed Cloudflare API response',
    );
  });

  it('uses the Cloudflare error message when available', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({
        success: false,
        errors: [{ code: 9109, message: 'Invalid access token' }],
        result: [],
      }),
    });
    await expect(upsertRecord(baseInput, ZONE, TOKEN)).rejects.toThrow('Invalid access token');
  });
});

// ---------------------------------------------------------------------------
// Response-shape parsing
// ---------------------------------------------------------------------------

describe('response-shape parsing', () => {
  it('handles list response with result as array correctly', async () => {
    const records = [makeRecord({ id: 'a' }), makeRecord({ id: 'b' })];
    mockListResponse(records);
    const result = await findMatchingRecords(ZONE, TOKEN, 'A', 'example.com');
    expect(Array.isArray(result)).toBe(true);
    expect(result).toHaveLength(2);
  });

  it('handles create/update response with result as object (not array)', async () => {
    mockListResponse([]);
    const record = makeRecord({ id: 'obj-result-id' });
    // Cloudflare returns result as a plain object (not an array) on create/update
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true, errors: [], result: record }),
    });

    const result = await upsertRecord(baseInput, ZONE, TOKEN);
    expect(result.recordId).toBe('obj-result-id');
  });
});
