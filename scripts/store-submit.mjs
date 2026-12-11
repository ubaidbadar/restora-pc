// Submits a built MSIX to the Microsoft Store using the Store submission API
// (manage.devcenter.microsoft.com). Run from the repo root in CI after the MSIX
// has been built. Exits 0 on success or when there is already a submission in
// flight (the next push retries); exits 1 on a real failure.
//
// Required env vars (GitHub secrets):
//   STORE_TENANT_ID, STORE_CLIENT_ID, STORE_CLIENT_SECRET — Entra ID app
//   associated with the Partner Center account (Manager role).
//   STORE_APP_ID — the Store ID of the app, e.g. 9N7V9CQFPB4H.
// Usage:
//   node scripts/store-submit.mjs --zip submission.zip --msix RestoraPOS-0.2.2.0.msix --version 0.2.2.0 --release-notes "…"

import { readFileSync } from 'node:fs';

const DEV_CENTER = 'https://manage.devcenter.microsoft.com/v1.0/my/applications';
const TOKEN_URL = (tenant) => `https://login.microsoftonline.com/${tenant}/oauth2/token`;

function arg(name) {
  const i = process.argv.indexOf(name);
  if (i === -1 || i + 1 >= process.argv.length) throw new Error(`Missing argument: ${name} <value>`);
  return process.argv[i + 1];
}

function env(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
}

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${DEV_CENTER}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = null; }
  return { ok: res.ok, status: res.status, body: json ?? text };
}

async function getAccessToken(tenantId, clientId, clientSecret) {
  const res = await fetch(TOKEN_URL(tenantId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
      resource: 'https://manage.devcenter.microsoft.com',
    }),
  });
  if (!res.ok) throw new Error(`Failed to obtain access token: HTTP ${res.status}`);
  const data = await res.json();
  if (!data.access_token) throw new Error('Access token response had no access_token');
  return data.access_token;
}

function looksLikeInFlightError(body) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return /already.*(in progress|pending|inflight|in-flight)|submission.*(in progress|pending)|another submission/i.test(text);
}

async function main() {
  const zipPath = arg('--zip');
  const msixName = arg('--msix');
  const version = arg('--version');
  const releaseNotes = arg('--release-notes');
  const tenantId = env('STORE_TENANT_ID');
  const clientId = env('STORE_CLIENT_ID');
  const clientSecret = env('STORE_CLIENT_SECRET');
  const appId = env('STORE_APP_ID');

  console.log(`Submitting ${msixName} (${version}) for app ${appId}...`);

  const token = await getAccessToken(tenantId, clientId, clientSecret);
  console.log('Access token obtained.');

  // If a submission is already pending, leave it alone when it is genuinely
  // in flight (committed and heading for certification) — the next push
  // retries. But a submission left in PendingCommit/CommitFailed was created
  // by a run that died before committing (e.g. run #4's 400 on the package
  // list); it can never enter certification, so delete it and carry on.
  const app = await api(`/${appId}`, { token });
  if (!app.ok) throw new Error(`Failed to read application ${appId}: HTTP ${app.status} ${JSON.stringify(app.body)}`);
  const pending = app.body.pendingApplicationSubmission;
  if (pending) {
    const pendingId = pending.id;
    if (!pendingId) {
      console.log('SKIP: a submission is pending but its id is unknown. Leaving it alone; the next push will retry.');
      return;
    }
    const pendingStatus = await api(`/${appId}/submissions/${pendingId}/status`, { token });
    const state = pendingStatus.ok ? pendingStatus.body.status : null;
    console.log(`Found pending submission ${pendingId} (status: ${state}).`);
    if (state === 'PendingCommit' || state === 'CommitFailed') {
      console.log(`Deleting orphaned submission ${pendingId} (status ${state}) so a fresh one can be created.`);
      const deleted = await api(`/${appId}/submissions/${pendingId}`, { method: 'DELETE', token });
      if (!deleted.ok) {
        if (deleted.status === 404 || deleted.status === 409) {
          console.log(`SKIP: could not delete orphaned submission ${pendingId} (HTTP ${deleted.status}); it may have moved on. Leaving it alone; the next push will retry.`);
          return;
        }
        throw new Error(`Failed to delete orphaned submission ${pendingId}: HTTP ${deleted.status} ${JSON.stringify(deleted.body)}`);
      }
      console.log(`Deleted orphaned submission ${pendingId}.`);
    } else {
      console.log('SKIP: a submission is already in flight for this app. Leaving it alone; the next push will retry.');
      return;
    }
  }

  // Create a new submission (a clone of the last published one).
  const created = await api(`/${appId}/submissions`, { method: 'POST', token });
  if (!created.ok) {
    if (created.status === 409 || looksLikeInFlightError(created.body)) {
      console.log(`SKIP: could not create a submission — one is already in flight (HTTP ${created.status}). The next push will retry.`);
      return;
    }
    throw new Error(`Failed to create submission: HTTP ${created.status} ${JSON.stringify(created.body)}`);
  }
  const submission = created.body;
  const submissionId = submission.id;
  const fileUploadUrl = submission.fileUploadUrl;
  if (!submissionId || !fileUploadUrl) throw new Error('Create-submission response had no submission id or fileUploadUrl');
  console.log(`Created submission ${submissionId}.`);

  // Point the submission at the new package and set "What's new".
  // The Store rejects an update that drops existing packages, so carry every
  // existing package forward marked PendingDelete (this app ships one X64
  // package, so the old version is fully replaced by the new one).
  const existingPackages = Array.isArray(submission.applicationPackages) ? submission.applicationPackages : [];
  submission.applicationPackages = [
    ...existingPackages.map((pkg) => ({ ...pkg, fileStatus: 'PendingDelete' })),
    { fileName: msixName, fileStatus: 'PendingUpload' },
  ];
  if (submission.listings && submission.listings['en-us'] && submission.listings['en-us'].baseListing) {
    submission.listings['en-us'].baseListing.releaseNotes = releaseNotes;
  } else {
    console.log('WARNING: en-us listing not found in the cloned submission; release notes not set.');
  }
  const updated = await api(`/${appId}/submissions/${submissionId}`, { method: 'PUT', token, body: submission });
  if (!updated.ok) throw new Error(`Failed to update submission ${submissionId}: HTTP ${updated.status} ${JSON.stringify(updated.body)}`);
  console.log('Submission updated with the new package and release notes.');

  // Upload the ZIP (containing the MSIX at its root) to Azure Blob Storage.
  const zipBytes = readFileSync(zipPath);
  const upload = await fetch(fileUploadUrl, {
    method: 'PUT',
    headers: { 'x-ms-blob-type': 'BlockBlob', 'Content-Type': 'application/octet-stream' },
    body: zipBytes,
  });
  if (!upload.ok) throw new Error(`Failed to upload submission ZIP: HTTP ${upload.status}`);
  console.log(`Uploaded ${zipPath} (${zipBytes.length} bytes).`);

  // Commit the submission into certification.
  const committed = await api(`/${appId}/submissions/${submissionId}/commit`, { method: 'POST', token });
  if (!committed.ok) throw new Error(`Failed to commit submission ${submissionId}: HTTP ${committed.status} ${JSON.stringify(committed.body)}`);
  console.log('Submission committed.');

  // Poll until pre-processing starts (success) or the commit fails.
  for (let attempt = 1; attempt <= 10; attempt++) {
    await new Promise((r) => setTimeout(r, 30_000));
    const status = await api(`/${appId}/submissions/${submissionId}/status`, { token });
    if (!status.ok) throw new Error(`Failed to read submission status: HTTP ${status.status}`);
    const state = status.body.status;
    console.log(`Commit status (attempt ${attempt}): ${state}`);
    if (state === 'PreProcessing') {
      console.log(`Done — submission ${submissionId} is in pre-processing and will enter certification.`);
      return;
    }
    if (state === 'CommitFailed') {
      throw new Error(`Commit failed: ${JSON.stringify(status.body.statusDetails ?? status.body)}`);
    }
  }
  console.log('WARNING: commit still in progress after polling; check Partner Center for submission ' + submissionId);
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
