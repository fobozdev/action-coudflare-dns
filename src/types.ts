export type DNSRecordType =
  | 'A'
  | 'AAAA'
  | 'CNAME'
  | 'MX'
  | 'NS'
  | 'TXT'
  | 'SRV'
  | 'CAA'
  | string;

export interface DNSRecordInput {
  type: DNSRecordType;
  name: string;
  content: string;
  ttl: number;
  proxied: boolean;
}

export interface CloudflareDNSRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  ttl: number;
  proxied: boolean;
}

export interface CloudflareListResponse {
  success: boolean;
  errors: CloudflareError[];
  result: CloudflareDNSRecord[];
}

export interface CloudflareRecordResponse {
  success: boolean;
  errors: CloudflareError[];
  result: CloudflareDNSRecord | null;
}

export interface CloudflareError {
  code: number;
  message: string;
}

export interface UpsertResult {
  recordId: string;
  name: string;
}
