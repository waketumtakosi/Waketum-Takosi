import { type BackupPayload, type DriveFileItem } from '../types/gtms';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const GTMS_FOLDER_NAME = 'Al-Bahjah GTMS';

async function driveFetch(url: string, accessToken: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers || {}),
    },
  });

  if (response.status === 401) {
    throw new Error('Sesi Google Drive telah berakhir. Silakan hubungkan kembali Google Drive.');
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Permintaan Google Drive gagal (${response.status}): ${text.slice(0, 200)}`);
  }
  return response;
}

export async function ensureGtmsFolder(accessToken: string): Promise<string> {
  const query = encodeURIComponent(
    `name = '${GTMS_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await driveFetch(
    `${DRIVE_API_BASE}/files?q=${query}&fields=files(id,name)&pageSize=5`,
    accessToken
  );
  const searchData = (await searchRes.json()) as { files?: Array<{ id: string; name: string }> };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await driveFetch(`${DRIVE_API_BASE}/files?fields=id,name`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: GTMS_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
      description: 'Penyimpanan dokumen resmi dan backup JSON Al-Bahjah GTMS',
    }),
  });
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function uploadFileToDrive(
  accessToken: string,
  file: File,
  folderId?: string
): Promise<DriveFileItem> {
  const targetFolderId = folderId || (await ensureGtmsFolder(accessToken));
  const metadata = {
    name: file.name,
    parents: [targetFolderId],
    description: 'Diunggah dari Al-Bahjah GTMS Pengurus Pusat',
  };

  const formData = new FormData();
  formData.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  formData.append('file', file);

  const res = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,size,webViewLink,modifiedTime`,
    accessToken,
    {
      method: 'POST',
      body: formData,
    }
  );

  return (await res.json()) as DriveFileItem;
}

export async function uploadBackupJsonToDrive(
  accessToken: string,
  backup: BackupPayload
): Promise<DriveFileItem> {
  const datePart = new Date().toISOString().slice(0, 10);
  const fileName = `Al-Bahjah-GTMS-Backup-${datePart}.json`;
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const file = new File([blob], fileName, { type: 'application/json' });
  return uploadFileToDrive(accessToken, file);
}

export async function listDriveFiles(accessToken: string): Promise<DriveFileItem[]> {
  const query = encodeURIComponent(
    "trashed = false and mimeType != 'application/vnd.google-apps.folder'"
  );
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files?q=${query}&orderBy=modifiedTime desc&pageSize=30&fields=files(id,name,mimeType,size,webViewLink,modifiedTime)`,
    accessToken
  );
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files || [];
}

export async function downloadDriveFileText(accessToken: string, fileId: string): Promise<string> {
  const res = await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, accessToken);
  return res.text();
}

export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, accessToken, {
    method: 'DELETE',
  });
}
