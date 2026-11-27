// Starts a private API server for tests: its own temporary database, codes printed instead of emailed,
// and no hosted services. Nothing here touches real data.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const BACKEND = path.resolve(import.meta.dirname, '..');

export async function startServer({ port = 4300, env: extra = {} } = {}) {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'lf-test-'));
  const env = {
    ...process.env, PORT: String(port), JWT_SECRET: 'test-secret', ALLOWED_EMAIL_DOMAIN: 'geu.ac.in',
    ADMIN_EMAILS: 'mod@geu.ac.in', PGLITE_DIR: path.join(dataDir, 'db'), UPLOAD_DIR: path.join(dataDir, 'uploads'), ...extra,
  };
  for (const key of ['DATABASE_URL', 'BREVO_API_KEY', 'SMTP_HOST', 'SUPABASE_URL', 'SEED_DEMO', 'CORS_ORIGINS', 'TRUST_PROXY']) delete env[key];

  const child = spawn(process.execPath, ['src/server.js'], { cwd: BACKEND, env });
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });

  const deadline = Date.now() + 60_000;
  while (!output.includes('running on')) {
    if (Date.now() > deadline) throw new Error(`Server did not start:\n${output}`);
    if (child.exitCode !== null) throw new Error(`Server exited:\n${output}`);
    await new Promise((r) => setTimeout(r, 100));
  }

  const base = `http://localhost:${port}/api`;
  const server = {
    base,
    uploadDir: path.join(dataDir, 'uploads'),
    // Multipart post, e.g. an item with a photo: fields is an object, file is { buffer, name, type }
    async upload(p, { token, fields = {}, file }) {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) form.append(k, v);
      if (file) form.append('image', new Blob([file.buffer], { type: file.type }), file.name);
      const res = await fetch(base + p, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
      return { status: res.status, data: await res.json().catch(() => ({})) };
    },
    output: () => output,
    // The [mail:dev] lines the server printed (emails it would have sent)
    mails: () => output.split('\n').filter((l) => l.includes('[mail:dev]')),
    async api(p, { method = 'GET', body, token, headers = {} } = {}) {
      const res = await fetch(base + p, {
        method,
        headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, data: await res.json().catch(() => ({})), headers: res.headers };
    },
    // Signs up and verifies a user, reading the code from the server output
    async user(name, email) {
      await server.api('/auth/register', { method: 'POST', body: { name, email, password: 'test1234' } });
      const code = await waitFor(() => output.match(new RegExp(`To: ${email.replace(/[.+]/g, '\\$&')} \\|[^|]+\\| CODE: (\\d{6})`))?.[1]);
      const { data } = await server.api('/auth/verify', { method: 'POST', body: { email, code } });
      return data; // { token, user }
    },
    async stop() {
      child.kill();
      await new Promise((r) => child.once('exit', r));
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
  return server;
}

// Polls until fn returns something truthy (e.g. an email line that is sent in the background)
export async function waitFor(fn, timeout = 3000) {
  const end = Date.now() + timeout;
  for (;;) {
    const value = fn();
    if (value) return value;
    if (Date.now() > end) return value;
    await new Promise((r) => setTimeout(r, 50));
  }
}
