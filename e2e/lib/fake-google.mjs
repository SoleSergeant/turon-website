// A small stand-in for Google Drive: the calls media-drive makes, with the behaviour its docs describe
// (resumable uploads: 308 + Range, 404 for an unknown address, one-time sign-in codes, quota).
export function fakeGoogle({ limit = 15e9, usage = 0 } = {}) {
  const g = {
    files: new Map(), uploads: new Map(), perms: new Map(), limit, usage, email: 'files@test.local',
    refresh: 'refresh-1', scope: 'https://www.googleapis.com/auth/drive.file', revoked: false, down: false, noAccount: new Set(), log: [], n: 0,
    names(parent) { return [...g.files.values()].filter((f) => !f.trashed && f.parents?.[0] === parent).map((f) => f.name); },
    path(id) { const f = g.files.get(id); return f ? [...(f.parents ? g.path(f.parents[0]) : []), f.name] : []; },
    byName(name) { return [...g.files.values()].find((f) => f.name === name); },
    /** One piece at an upload address; shared by the function's relay and the browser test. */
    put(url, range, body) {
      const u = g.uploads.get(url);
      if (!u) return { status: 404 };
      const total = Number(range.split('/')[1]);
      const m = /^bytes (\d+)-(\d+)\//.exec(range);
      if (m) {
        if (Number(m[1]) !== u.got.length) return { status: 400 };
        if (Number(m[2]) + 1 !== total && body.length % (256 * 1024)) return { status: 400 };
        u.got = Buffer.concat([u.got, body]);
      }
      if (u.got.length === total) {
        if (!g.files.has(u.meta.id)) { g.files.set(u.meta.id, { ...u.meta, size: total, body: u.got }); g.usage += total; }
        return { status: 200 };
      }
      return { status: 308, range: u.got.length ? `bytes=0-${u.got.length - 1}` : undefined };
    },
    http: async (url, init = {}) => {
      const u = new URL(url), method = init.method ?? 'GET';
      const headers = new Headers(init.headers);
      g.log.push(`${method} ${u.host}${u.pathname}`);
      if (g.down) throw new TypeError('network');
      const send = (body, status = 200, h = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: h });
      const fail = (status, reason) => send({ error: { errors: [{ reason }], message: reason } }, status);
      if (u.host === 'oauth2.googleapis.com') {
        const p = new URLSearchParams(init.body);
        if (u.pathname === '/revoke') { g.revoked = true; return send({}); }
        if (p.get('client_secret') !== 'secret') return send({ error: 'invalid_client' }, 401);
        if (p.get('grant_type') === 'authorization_code') {
          if (p.get('code') !== 'good' || p.get('redirect_uri') !== 'https://team.turon.one/tasks/drive') return send({ error: 'invalid_grant' }, 400);
          g.revoked = false;
          return send({ access_token: 'access', refresh_token: g.refresh, scope: g.scope });
        }
        return g.revoked || p.get('refresh_token') !== g.refresh ? send({ error: 'invalid_grant' }, 400) : send({ access_token: 'access' });
      }
      if (g.uploads.has(url) || u.searchParams.has('upload_id')) {
        const r = g.put(url, headers.get('content-range'), Buffer.from(init.body ?? ''));
        return new Response(null, { status: r.status, headers: r.range ? { Range: r.range } : {} });
      }
      if (headers.get('authorization') !== 'Bearer access') return fail(401, 'authError');
      const body = init.body ? JSON.parse(init.body) : null;
      if (u.pathname === '/upload/drive/v3/files') {
        if (g.usage + Number(headers.get('x-upload-content-length')) > g.limit) return fail(403, 'storageQuotaExceeded');
        const at = `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=${++g.n}`;
        g.uploads.set(at, { meta: body, origin: headers.get('origin'), got: Buffer.alloc(0) });
        return send({}, 200, { Location: at });
      }
      const path = u.pathname.replace('/drive/v3', '');
      if (path === '/about') return send({ user: { emailAddress: g.email }, storageQuota: { limit: g.limit === null ? undefined : String(g.limit), usage: String(g.usage) } });
      if (path === '/files/generateIds') return send({ ids: [`gen-${++g.n}`] });
      if (path === '/files' && method === 'POST') { const id = `folder-${++g.n}`; g.files.set(id, { id, ...body }); g.perms.set(id, [{ id: 'own', role: 'owner', type: 'user', emailAddress: g.email }]); return send({ id }); }
      if (path === '/files') {
        const q = u.searchParams.get('q');
        const marks = [...q.matchAll(/key='([^']*)' and value='([^']*)'/g)], parent = /'([^']*)' in parents/.exec(q)?.[1];
        return send({ files: [...g.files.values()].filter((f) => !f.trashed && marks.every(([, k, v]) => f.appProperties?.[k] === v) && (!parent || f.parents?.[0] === parent)).slice(0, 1).map(({ id }) => ({ id })) });
      }
      const [, , id, sub, permission] = path.split('/');
      const f = g.files.get(id);
      if (!f) return fail(404, 'notFound');
      if (sub === 'permissions') {
        const list = g.perms.get(id);
        if (method === 'GET') return send({ permissions: list });
        if (method === 'DELETE') { g.perms.set(id, list.filter((p) => p.id !== permission)); return new Response(null, { status: 204 }); }
        if (g.noAccount.has(body.emailAddress)) return fail(400, 'invalidSharingRequest');
        list.push({ id: `p${++g.n}`, ...body }); return send({ id: 'p' });
      }
      if (method === 'PATCH') { Object.assign(f, body); return send({ id }); }
      if (u.searchParams.get('alt') === 'media') return new Response(f.body);
      return send({ size: String(f.size) });
    },
  };
  return g;
}
