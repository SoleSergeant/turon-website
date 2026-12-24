// The few Google calls media-drive needs. No dependencies; `http` is passed in, so the tests run
// this file as it is against a fake Google (e2e/lib/fake-google.mjs).

export type Http = (url: string, init?: RequestInit) => Promise<Response>;

/** full: no space left. revoked: Google no longer accepts our connection. gone: no such file. */
export class GoogleError extends Error {
  kind: 'full' | 'revoked' | 'gone' | 'other';
  constructor(kind: GoogleError['kind'], message: string) { super(message); this.kind = kind; }
}

export const SCOPE = 'https://www.googleapis.com/auth/drive.file'; // only files this platform makes
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const TOKEN = 'https://oauth2.googleapis.com/token';
const FOLDER = 'application/vnd.google-apps.folder';
const quote = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

export interface NewFile { id: string; name: string; parent: string; mime: string; size: number; description: string; props: Record<string, string> }
export interface Permission { id: string; emailAddress?: string; role: string; type: string }

export function consentUrl(clientId: string, redirect: string, state: string) {
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent select_account', state })}`;
}

async function token(http: Http, params: Record<string, string>) {
  const res = await http(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() });
  const body = await res.json().catch(() => ({}));
  if (res.ok) return body as { access_token: string; refresh_token?: string; scope?: string };
  throw new GoogleError(body.error === 'invalid_grant' ? 'revoked' : 'other', `Google sign-in: ${body.error ?? res.status}`);
}

export const exchange = (http: Http, id: string, secret: string, code: string, redirect: string) =>
  token(http, { client_id: id, client_secret: secret, code, redirect_uri: redirect, grant_type: 'authorization_code' });

/** Drive, signed in with the saved connection. */
export async function drive(http: Http, id: string, secret: string, refresh: string) {
  const { access_token } = await token(http, { client_id: id, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token' });
  return driveWith(http, access_token);
}

export function driveWith(http: Http, access: string) {
  const raw = async (url: string, init: RequestInit = {}) => {
    const res = await http(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${access}` } });
    if (res.ok) return res;
    const body = await res.json().catch(() => ({}));
    const reason = body?.error?.errors?.[0]?.reason ?? '';
    const kind = /storageQuotaExceeded|quotaExceeded$/.test(reason) && res.status === 403 ? 'full' : res.status === 401 ? 'revoked' : res.status === 404 ? 'gone' : 'other';
    throw new GoogleError(kind, `Google Drive: ${res.status} ${reason || body?.error?.message || ''}`.trim());
  };
  const call = async (path: string, init: RequestInit = {}) => {
    const res = await raw(`${API}${path}`, init.body ? { ...init, headers: { 'Content-Type': 'application/json' } } : init);
    return res.status === 204 ? null : res.json();
  };
  const find = async (q: string) => (await call(`/files?${new URLSearchParams({ q: `${q} and mimeType = '${FOLDER}' and trashed = false`, fields: 'files(id)', orderBy: 'createdTime', pageSize: '1' })}`)).files[0]?.id as string | undefined;

  return {
    async about(): Promise<{ email: string; used: number; limit: number | null }> {
      const a = await call('/about?fields=user(emailAddress),storageQuota(limit,usage)');
      return { email: a.user.emailAddress, used: Number(a.storageQuota?.usage ?? 0), limit: a.storageQuota?.limit ? Number(a.storageQuota.limit) : null };
    },
    /** The folder carrying this mark, or a new one. The mark survives a rename. */
    async folder(name: string, parent: string | null, props: Record<string, string>): Promise<string> {
      const marks = Object.entries(props).map(([k, v]) => `appProperties has { key=${quote(k)} and value=${quote(v)} }`);
      const found = await find([...marks, ...(parent ? [`${quote(parent)} in parents`] : [])].join(' and '));
      if (found) return found;
      return (await call('/files?fields=id', { method: 'POST', body: JSON.stringify({ name, mimeType: FOLDER, appProperties: props, ...(parent ? { parents: [parent] } : {}) }) })).id;
    },
    async newId(): Promise<string> { return (await call('/files/generateIds?count=1&space=drive&type=files')).ids[0]; },
    /** A one-time upload address. `origin` is the page that will send to it: Google allows that browser. */
    async startUpload(f: NewFile, origin: string): Promise<string> {
      const res = await raw(`${UPLOAD}?uploadType=resumable&fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': f.mime, 'X-Upload-Content-Length': String(f.size), Origin: origin },
        body: JSON.stringify({ id: f.id, name: f.name, parents: [f.parent], description: f.description, appProperties: f.props }),
      });
      await res.body?.cancel();
      const url = res.headers.get('location');
      if (!url?.startsWith('https://www.googleapis.com/')) throw new GoogleError('other', 'Google Drive gave no upload address');
      return url;
    },
    async size(id: string): Promise<number> { return Number((await call(`/files/${id}?fields=size`)).size); },
    describe: (id: string, description: string) => call(`/files/${id}?fields=id`, { method: 'PATCH', body: JSON.stringify({ description }) }),
    trash: (id: string) => call(`/files/${id}?fields=id`, { method: 'PATCH', body: JSON.stringify({ trashed: true }) }),
    content: (id: string) => raw(`${API}/files/${id}?alt=media`),
    async permissions(id: string): Promise<Permission[]> { return (await call(`/files/${id}/permissions?pageSize=100&fields=permissions(id,emailAddress,role,type)`)).permissions; },
    share: (id: string, email: string) => call(`/files/${id}/permissions?sendNotificationEmail=false&fields=id`, { method: 'POST', body: JSON.stringify({ type: 'user', role: 'reader', emailAddress: email }) }),
    unshare: (id: string, permission: string) => call(`/files/${id}/permissions/${permission}`, { method: 'DELETE' }),
  };
}
export type Drive = ReturnType<typeof driveWith>;
