// lib/fetcher.js — resilient HTTP fetch utilities.
// Node's fetch is blocked by some servers (TLS fingerprint filtering, e.g.
// radio-browser.info). We try native fetch first, then fall back to curl.
import { spawn } from 'node:child_process';
import { PassThrough, Readable } from 'node:stream';

const UA = 'VLC/3.0.21 LibVLC/3.0.21';
const HDR_END = Buffer.from('\r\n\r\n');

function headerArgs(headers = {}) {
  const args = ['-A', headers['User-Agent'] || UA];
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === 'user-agent') continue;
    args.push('-H', `${k}: ${v}`);
  }
  return args;
}

/* ------------------------------------------------------------------ */
/* buffered curl (body + footer meta) — good for JSON / manifests      */
/* ------------------------------------------------------------------ */
export function curlBuffer(url, { headers = {}, method = 'GET', maxTimeSec = 20 } = {}) {
  return new Promise((resolve) => {
    const FOOT = '\n__GGFOOT__';
    const args = [
      '-sS', '-L', '--connect-timeout', '8', '--max-time', String(maxTimeSec),
      ...headerArgs(headers),
      '-w', `${FOOT}%{http_code} %{content_type}`,
    ];
    if (method !== 'GET') args.push('-X', method);
    args.push(url);
    const cp = spawn('curl', args);
    const chunks = [];
    cp.stdout.on('data', (d) => chunks.push(d));
    cp.stderr.on('data', () => {});
    cp.on('error', () => {});
    cp.on('close', (code) => {
      let buf = Buffer.concat(chunks);
      const idx = buf.lastIndexOf(Buffer.from(FOOT));
      if (idx === -1) return resolve({ status: 0, ct: '', body: buf, failed: true });
      const meta = buf.slice(idx + FOOT.length).toString('utf8');
      buf = buf.slice(0, idx);
      const parts = meta.split(' ');
      resolve({
        status: parseInt(parts[0], 10) || 0,
        ct: (parts[1] || '').toLowerCase(),
        body: buf,
        failed: false,
      });
    });
  });
}

/* ------------------------------------------------------------------ */
/* streaming curl (-i incremental header parse) — for live proxies     */
/* ------------------------------------------------------------------ */
export function curlStream(url, { headers = {}, method = 'GET', signal } = {}) {
  return new Promise((resolve, reject) => {
    const args = ['-sS', '-L', '-i', '--connect-timeout', '10', ...headerArgs(headers)];
    if (method !== 'GET') args.push('-X', method);
    args.push(url);
    const cp = spawn('curl', args);
    const chunks = [];
    let resolved = false;
    let rejected = false;
    let pass = null;
    let killed = false;

    const kill = () => {
      killed = true;
      try { cp.kill('SIGKILL'); } catch {}
    };
    if (signal) {
      signal.addEventListener('abort', kill, { once: true });
    }
    const rawReject = reject;
    reject = (e) => { rejected = true; rawReject(e); };

    const tryResolve = () => {
      const buf = Buffer.concat(chunks);
      let pos = 0;
      let lastBlock = null;
      while (true) {
        if (pos + 5 > buf.length) break; // might still be a header start
        if (buf.slice(pos, pos + 5).toString('utf8') !== 'HTTP/') break; // body starts here
        const e = buf.indexOf(HDR_END, pos);
        if (e === -1) return null; // need more data
        lastBlock = buf.slice(pos, e).toString('utf8');
        pos = e + 4;
      }
      if (lastBlock === null) return null; // nothing parsed yet
      const lines = lastBlock.split('\r\n');
      const statusLine = lines.shift() || '';
      const status = parseInt((statusLine.match(/^HTTP\/[\d.]+\s+(\d{3})/) || [])[1], 10) || 0;
      let ct = '';
      for (const l of lines) {
        const m = l.match(/^content-type:\s*(.*)$/i);
        if (m) ct = m[1].trim().toLowerCase();
      }
      const body = buf.slice(pos);
      pass = new PassThrough();
      resolved = true;
      resolve({ status, ct, stream: Readable.toWeb(pass), bodyStart: body });
      return body;
    };

    cp.stdout.on('data', (chunk) => {
      if (resolved) {
        pass.write(chunk);
        return;
      }
      chunks.push(chunk);
      const body = tryResolve();
      if (body) pass.write(body);
    });
    cp.stdout.on('end', () => {
      if (!resolved) {
        // response without body (e.g. HEAD-like or empty)
        const ok = tryResolveAtEnd();
        if (!ok) reject(new Error('curl stream ended without headers'));
        else resolve({ status: ok.status, ct: ok.ct, stream: Readable.toWeb(pass), empty: true });
      } else {
        pass.end();
      }
    });
    cp.stderr.on('data', () => {});
    cp.on('error', (e) => {
      if (!resolved) reject(e);
    });
    cp.on('close', () => {
      if (resolved) pass.end();
      else if (!rejected) reject(new Error('curl exited before headers'));
    });

    function tryResolveAtEnd() {
      const buf = Buffer.concat(chunks);
      if (buf.length === 0) return null;
      if (!buf.slice(0, 5).toString('utf8').startsWith('HTTP/')) return null;
      // headers ended, no body: force final block parse
      let pos = 0;
      let lastBlock = null;
      while (true) {
        if (pos + 5 > buf.length) break;
        if (buf.slice(pos, pos + 5).toString('utf8') !== 'HTTP/') break;
        const e = buf.indexOf(HDR_END, pos);
        if (e === -1) break;
        lastBlock = buf.slice(pos, e).toString('utf8');
        pos = e + 4;
      }
      if (lastBlock === null) return null;
      const lines = lastBlock.split('\r\n');
      const statusLine = lines.shift() || '';
      const status = parseInt((statusLine.match(/^HTTP\/[\d.]+\s+(\d{3})/) || [])[1], 10) || 0;
      let ct = '';
      for (const l of lines) {
        const m = l.match(/^content-type:\s*(.*)$/i);
        if (m) ct = m[1].trim().toLowerCase();
      }
      pass = new PassThrough();
      resolved = true;
      return { status, ct };
    }
  });
}

/* ------------------------------------------------------------------ */
/* smart helpers: native fetch first, curl fallback                     */
/* ------------------------------------------------------------------ */

export async function smartText(url, { headers = {}, method = 'GET', timeoutMs = 15000, signal } = {}) {
  try {
    const res = await fetch(url, {
      headers,
      method,
      redirect: 'follow',
      signal: signal || AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    return {
      status: res.status,
      ct: (res.headers.get('content-type') || '').toLowerCase(),
      text,
      finalUrl: res.url || url,
    };
  } catch (e) {
    const r = await curlBuffer(url, {
      headers,
      method,
      maxTimeSec: Math.ceil(timeoutMs / 1000),
    });
    return {
      status: r.status,
      ct: r.ct,
      text: r.body ? r.body.toString('utf8') : '',
      finalUrl: url,
      viaCurl: true,
      failed: r.failed,
    };
  }
}

export async function smartStream(url, { headers = {}, method = 'GET', signal } = {}) {
  try {
    const res = await fetch(url, { headers, method, redirect: 'follow', signal });
    return {
      status: res.status,
      ct: (res.headers.get('content-type') || '').toLowerCase(),
      stream: res.body,
      finalUrl: res.url || url,
      viaCurl: false,
    };
  } catch (e) {
    const r = await curlStream(url, { headers, method, signal });
    return { ...r, finalUrl: url, viaCurl: true };
  }
}

export async function smartJSON(url, { headers = {}, timeoutMs = 60000 } = {}) {
  const r = await smartText(url, { headers, timeoutMs });
  if (r.status >= 200 && r.status < 300) {
    try {
      return JSON.parse(r.text);
    } catch {}
  }
  const err = new Error('HTTP ' + r.status + ' for ' + url);
  err.status = r.status;
  throw err;
}
