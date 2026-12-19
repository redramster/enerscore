import type { Remote, RemotePdf, SyncDrive } from '../sync';

/** Google no longer accepts the access token. The user must reconnect. */
export class AuthExpired extends Error {
  constructor() {
    super('The access to Google Drive has ended.');
  }
}

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER_TYPE = 'application/vnd.google-apps.folder';
const FOLDER_NAME = 'Enerscore';
const PLAYLISTS_NAME = 'Enerscore playlists.json';

/**
 * The score files of the app in the user's Google Drive. The files carry the score
 * id as an app property, and the app finds them by that property. The folder only
 * keeps the user's Drive tidy.
 */
export class Drive implements SyncDrive {
  private folder: Promise<string> | null = null;

  constructor(
    private readonly token: () => string | null,
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
  ) {}

  private async call(url: string, init: RequestInit = {}): Promise<Response> {
    const token = this.token();
    if (!token) throw new AuthExpired();
    const response = await this.fetchFn(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });
    if (response.status === 401) throw new AuthExpired();
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(`Google Drive error ${response.status}: ${body?.error?.message ?? ''}`.trim());
    }
    return response;
  }

  async list(): Promise<Remote[]> {
    const remotes: Remote[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({
        q: "appProperties has { key='app' and value='enerscore' } and trashed=false",
        fields: 'nextPageToken, files(id, md5Checksum, modifiedTime, appProperties)',
        pageSize: '1000',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const page = await (await this.call(`${API}?${params}`)).json();
      for (const file of page.files ?? []) {
        const scoreId = file.appProperties?.scoreId;
        if (typeof scoreId !== 'string') continue;
        remotes.push({ fileId: file.id, scoreId, rev: String(file.md5Checksum ?? ''), modifiedAt: Date.parse(file.modifiedTime) || 0 });
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
    return remotes;
  }

  async listPdfs(): Promise<RemotePdf[]> {
    const pdfs: RemotePdf[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({
        q: "appProperties has { key='app' and value='enerscore-pdf' } and trashed=false",
        fields: 'nextPageToken, files(id, createdTime, appProperties)',
        pageSize: '1000',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const page = await (await this.call(`${API}?${params}`)).json();
      for (const f of page.files ?? []) {
        const file = f.appProperties?.file;
        if (typeof file === 'string') pdfs.push({ driveId: f.id, file, createdAt: Date.parse(f.createdTime) || 0 });
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
    return pdfs;
  }

  /** A PDF goes up whole in one request; imported PDFs are at most 5 MB, the limit of this kind of upload. */
  async uploadPdf(file: string, name: string, data: ArrayBuffer): Promise<void> {
    const parents = [await this.folderId()];
    const boundary = `enerscore-${crypto.randomUUID()}`;
    const metadata = { name, parents, mimeType: 'application/pdf', appProperties: { app: 'enerscore-pdf', file } };
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`,
      data,
      `\r\n--${boundary}--`,
    ]);
    await this.call(`${UPLOAD}?uploadType=multipart&fields=id`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
  }

  async downloadPdf(driveId: string): Promise<ArrayBuffer> {
    return (await this.call(`${API}/${driveId}?alt=media`)).arrayBuffer();
  }

  /** The playlists files of the app, oldest first. There is one, unless two devices made one at the same time. */
  async listPlaylistFiles(): Promise<string[]> {
    const params = new URLSearchParams({
      q: "appProperties has { key='app' and value='enerscore-playlists' } and trashed=false",
      fields: 'files(id)',
      orderBy: 'createdTime',
      pageSize: '100',
    });
    const page = await (await this.call(`${API}?${params}`)).json();
    return (page.files ?? []).map((f: { id: string }) => f.id);
  }

  /** Writes the playlists file, or makes it in the Enerscore folder when fileId is null. Returns its file id. */
  async savePlaylists(fileId: string | null, text: string): Promise<string> {
    if (fileId) return (await this.send('PATCH', `${UPLOAD}/${fileId}`, {}, text)).fileId;
    const parents = [await this.folderId()];
    return (await this.send('POST', UPLOAD, { name: PLAYLISTS_NAME, parents, appProperties: { app: 'enerscore-playlists' } }, text)).fileId;
  }

  async download(fileId: string): Promise<string> {
    return (await this.call(`${API}/${fileId}?alt=media`)).text();
  }

  private folderId(): Promise<string> {
    this.folder ??= (async () => {
      const params = new URLSearchParams({ q: `mimeType='${FOLDER_TYPE}' and name='${FOLDER_NAME}' and trashed=false`, fields: 'files(id)' });
      const found = await (await this.call(`${API}?${params}`)).json();
      if (found.files?.[0]?.id) return found.files[0].id as string;
      const made = await this.call(`${API}?fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_TYPE }),
      });
      return (await made.json()).id as string;
    })();
    // A failed lookup must not stay as the answer.
    this.folder.catch(() => (this.folder = null));
    return this.folder;
  }

  private async send(method: 'POST' | 'PATCH', url: string, metadata: object, text: string): Promise<{ fileId: string; rev: string }> {
    const boundary = `enerscore-${crypto.randomUUID()}`;
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${text}\r\n--${boundary}--`;
    const response = await this.call(`${url}?uploadType=multipart&fields=id,md5Checksum`, {
      method,
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
    const file = await response.json();
    return { fileId: file.id, rev: String(file.md5Checksum ?? '') };
  }

  async create(scoreId: string, name: string, text: string): Promise<{ fileId: string; rev: string }> {
    const parents = [await this.folderId()];
    return this.send('POST', UPLOAD, { name, parents, appProperties: { app: 'enerscore', scoreId } }, text);
  }

  update(fileId: string, name: string, text: string): Promise<{ fileId: string; rev: string }> {
    return this.send('PATCH', `${UPLOAD}/${fileId}`, { name }, text);
  }

  /**
   * Marks the current revision of a file "Keep forever". Drive otherwise deletes an old
   * revision after 30 days or 100 newer revisions. rev is the content mark that this
   * device synced last. Returns false, and marks nothing, when the file in Drive has
   * other content, because then the revision is not the version that the user sees.
   */
  async keepVersion(fileId: string, rev: string): Promise<boolean> {
    const file = await (await this.call(`${API}/${fileId}?fields=headRevisionId,md5Checksum`)).json();
    if (!file.headRevisionId || file.md5Checksum !== rev) return false;
    await this.call(`${API}/${fileId}/revisions/${file.headRevisionId}?fields=id`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keepForever: true }),
    });
    return true;
  }

  /** Moves the file to the Drive trash, where the user can still restore it for 30 days. */
  async trash(fileId: string): Promise<void> {
    try {
      await this.call(`${API}/${fileId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) });
    } catch (err) {
      if (!(err instanceof Error && err.message.startsWith('Google Drive error 404'))) throw err;
    }
  }
}
