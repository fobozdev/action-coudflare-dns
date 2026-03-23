import * as core from '@actions/core';
import { upsertRecord } from './client';
import { DNSRecordInput } from './types';

async function run(): Promise<void> {
  try {
    const type = core.getInput('type', { required: true }).trim();
    const name = core.getInput('name', { required: true }).trim();
    const content = core.getInput('content', { required: true }).trim();
    const ttlRaw = core.getInput('ttl', { required: false }) || '1';
    const proxiedRaw = core.getInput('proxied', { required: false }) || 'false';
    const token = core.getInput('token', { required: true }).trim();
    const zone = core.getInput('zone', { required: true }).trim();

    if (!type) throw new Error('Input "type" must not be empty');
    if (!name) throw new Error('Input "name" must not be empty');
    if (!content) throw new Error('Input "content" must not be empty');
    if (!token) throw new Error('Input "token" must not be empty');
    if (!zone) throw new Error('Input "zone" must not be empty');

    const ttl = parseInt(ttlRaw, 10);
    if (isNaN(ttl) || ttl < 1) {
      throw new Error(`Input "ttl" must be a positive integer, got: ${ttlRaw}`);
    }

    const proxied = proxiedRaw.toLowerCase() === 'true';

    const input: DNSRecordInput = { type, name, content, ttl, proxied };

    core.info(`Upserting ${type} record "${name}" in zone ${zone}…`);

    const result = await upsertRecord(input, zone, token);

    core.setOutput('record_id', result.recordId);
    core.setOutput('name', result.name);

    core.info(`Done. record_id=${result.recordId} name=${result.name}`);
  } catch (error) {
    if (error instanceof Error) {
      core.setFailed(error.message);
    } else {
      core.setFailed('An unexpected error occurred');
    }
  }
}

run();
