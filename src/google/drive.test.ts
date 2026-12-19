import { describe, expect, it, vi } from 'vitest';
import { AuthExpired, Drive } from './drive';

type Call = { url: string; method: string; headers: Record<string, string>; body: string | undefined };

function setup(answers: Array<{ status?: number; json?: unknown; text?: string }>, token: string | null = 'tok') {
  const calls: Call[] = [];
  const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET', headers: (init?.headers ?? {}) as Record<string, string>, body: init?.body as string | undefined });
    const answer = answers.shift() ?? { json: {} };
    return new Response(answer.text ?? JSON.stringify(answer.json ?? {}), { status: answer.status ?? 200 });
  });
  return { drive: new Drive(() => token, fetchFn as typeof fetch), calls };
}

describe('Drive', () => {
  it('lists the score files of the app, with the score id and the content mark', async () => {
    const { drive, calls } = setup([
      { json: { files: [{ id: 'f1', md5Checksum: 'm1', modifiedTime: '2026-12-13T10:00:00.000Z', appProperties: { app: 'enerscore', scoreId: 'a' } }], nextPageToken: 'p2' } },
      { json: { files: [{ id: 'f2', md5Checksum: 'm2', modifiedTime: '2026-12-13T11:00:00.000Z', appProperties: { app: 'enerscore', scoreId: 'b' } }, { id: 'f3', appProperties: {} }] } },
    ]);
    expect(await drive.list()).toEqual([
      { fileId: 'f1', scoreId: 'a', rev: 'm1', modifiedAt: Date.parse('2026-12-13T10:00:00.000Z') },
      { fileId: 'f2', scoreId: 'b', rev: 'm2', modifiedAt: Date.parse('2026-12-13T11:00:00.000Z') },
    ]);
    expect(calls[0].headers.Authorization).toBe('Bearer tok');
    const q = new URL(calls[0].url).searchParams.get('q')!;
    expect(q).toContain("appProperties has { key='app' and value='enerscore' }");
    expect(q).toContain('trashed=false');
    expect(new URL(calls[1].url).searchParams.get('pageToken')).toBe('p2');
  });

  it('downloads the text of a file', async () => {
    const { drive, calls } = setup([{ text: '{"name":"A"}' }]);
    expect(await drive.download('f1')).toBe('{"name":"A"}');
    expect(calls[0].url).toContain('/drive/v3/files/f1?alt=media');
  });

  it('creates a file in the Enerscore folder, and makes the folder the first time', async () => {
    const { drive, calls } = setup([
      { json: { files: [] } },
      { json: { id: 'folder1' } },
      { json: { id: 'f1', md5Checksum: 'm1' } },
      { json: { id: 'f2', md5Checksum: 'm2' } },
    ]);
    expect(await drive.create('a', 'A.score.json', '{"x":1}')).toEqual({ fileId: 'f1', rev: 'm1' });
    expect(JSON.parse(calls[1].body!)).toEqual({ name: 'Enerscore', mimeType: 'application/vnd.google-apps.folder' });
    expect(calls[2].method).toBe('POST');
    expect(calls[2].url).toContain('/upload/drive/v3/files?uploadType=multipart');
    expect(calls[2].headers['Content-Type']).toMatch(/^multipart\/related; boundary=/);
    expect(calls[2].body).toContain('"parents":["folder1"]');
    expect(calls[2].body).toContain('"appProperties":{"app":"enerscore","scoreId":"a"}');
    expect(calls[2].body).toContain('{"x":1}');
    await drive.create('b', 'B.score.json', '{}');
    expect(calls).toHaveLength(4);   // the folder is known now
  });

  it('lists the PDFs of the app by their PDF id', async () => {
    const { drive, calls } = setup([
      { json: { files: [{ id: 'd1', createdTime: '2026-12-14T10:00:00.000Z', appProperties: { app: 'enerscore-pdf', file: 'pdf1' } }, { id: 'd2', appProperties: {} }] } },
    ]);
    expect(await drive.listPdfs()).toEqual([{ driveId: 'd1', file: 'pdf1', createdAt: Date.parse('2026-12-14T10:00:00.000Z') }]);
    expect(new URL(calls[0].url).searchParams.get('q')).toContain("appProperties has { key='app' and value='enerscore-pdf' }");
  });

  it('uploads a PDF with its bytes and its PDF id, and downloads its bytes', async () => {
    const { drive, calls } = setup([{ json: { files: [{ id: 'folder1' }] } }, { json: { id: 'd1' } }, { text: '%PDF-x' }]);
    await drive.uploadPdf('pdf1', 'Song.pdf', new Uint8Array([37, 80, 68, 70, 45, 120]).buffer);
    const body = await (calls[1].body as unknown as Blob).text();
    expect(calls[1].url).toContain('/upload/drive/v3/files?uploadType=multipart');
    expect(body).toContain('"appProperties":{"app":"enerscore-pdf","file":"pdf1"}');
    expect(body).toContain('"parents":["folder1"]');
    expect(body).toContain('Content-Type: application/pdf\r\n\r\n%PDF-x\r\n');
    const back = await drive.downloadPdf('d1');
    expect(new TextDecoder().decode(back)).toBe('%PDF-x');
    expect(calls[2].url).toContain('/drive/v3/files/d1?alt=media');
  });

  it('uses the folder that exists', async () => {
    const { drive, calls } = setup([{ json: { files: [{ id: 'old' }] } }, { json: { id: 'f1', md5Checksum: 'm1' } }]);
    await drive.create('a', 'A.score.json', '{}');
    expect(calls[1].body).toContain('"parents":["old"]');
  });

  it('writes over a file and renames it', async () => {
    const { drive, calls } = setup([{ json: { id: 'f1', md5Checksum: 'm9' } }]);
    expect(await drive.update('f1', 'New.score.json', '{"y":2}')).toEqual({ fileId: 'f1', rev: 'm9' });
    expect(calls[0].method).toBe('PATCH');
    expect(calls[0].url).toContain('/upload/drive/v3/files/f1?uploadType=multipart');
    expect(calls[0].body).toContain('"name":"New.score.json"');
    expect(calls[0].body).not.toContain('parents');
  });

  it('lists the playlists files, oldest first', async () => {
    const { drive, calls } = setup([{ json: { files: [{ id: 'p1' }, { id: 'p2' }] } }]);
    expect(await drive.listPlaylistFiles()).toEqual(['p1', 'p2']);
    const params = new URL(calls[0].url).searchParams;
    expect(params.get('q')).toContain("appProperties has { key='app' and value='enerscore-playlists' }");
    expect(params.get('q')).toContain('trashed=false');
    expect(params.get('orderBy')).toBe('createdTime');
  });

  it('makes the playlists file in the folder, then writes over it', async () => {
    const { drive, calls } = setup([{ json: { files: [{ id: 'folder' }] } }, { json: { id: 'p1' } }, { json: { id: 'p1' } }]);
    expect(await drive.savePlaylists(null, '{"version":1}')).toBe('p1');
    expect(calls[1].method).toBe('POST');
    expect(calls[1].body).toContain('"name":"Enerscore playlists.json"');
    expect(calls[1].body).toContain('"parents":["folder"]');
    expect(calls[1].body).toContain('"app":"enerscore-playlists"');
    expect(calls[1].body).toContain('{"version":1}');
    expect(await drive.savePlaylists('p1', '{"version":1,"x":2}')).toBe('p1');
    expect(calls[2].method).toBe('PATCH');
    expect(calls[2].url).toContain('/files/p1?uploadType=multipart');
    expect(calls[2].body).toContain('{"version":1,"x":2}');
  });

  it('moves a file to the Drive trash', async () => {
    const { drive, calls } = setup([{ json: {} }]);
    await drive.trash('f1');
    expect(calls[0].method).toBe('PATCH');
    expect(JSON.parse(calls[0].body!)).toEqual({ trashed: true });
  });

  it('marks the current revision of a file "Keep forever"', async () => {
    const { drive, calls } = setup([{ json: { headRevisionId: 'r7', md5Checksum: 'm1' } }, { json: { id: 'r7' } }]);
    expect(await drive.keepVersion('f1', 'm1')).toBe(true);
    expect(calls[0].method).toBe('GET');
    expect(calls[0].url).toContain('/drive/v3/files/f1?fields=headRevisionId,md5Checksum');
    expect(calls[1].method).toBe('PATCH');
    expect(calls[1].url).toContain('/drive/v3/files/f1/revisions/r7');
    expect(JSON.parse(calls[1].body!)).toEqual({ keepForever: true });
  });

  it('does not mark a revision with other content than this device synced', async () => {
    const { drive, calls } = setup([{ json: { headRevisionId: 'r8', md5Checksum: 'm2' } }]);
    expect(await drive.keepVersion('f1', 'm1')).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it('treats a file that is already gone as trashed', async () => {
    const { drive } = setup([{ status: 404, json: { error: { message: 'File not found' } } }]);
    await expect(drive.trash('f1')).resolves.toBeUndefined();
  });

  it('reports that the access ended', async () => {
    await expect(setup([{ status: 401 }]).drive.list()).rejects.toBeInstanceOf(AuthExpired);
    await expect(setup([], null).drive.list()).rejects.toBeInstanceOf(AuthExpired);
  });

  it('reports the message of Google for other failures', async () => {
    const { drive } = setup([{ status: 403, json: { error: { message: 'Drive API is off' } } }]);
    await expect(drive.list()).rejects.toThrow('Google Drive error 403: Drive API is off');
  });
});
