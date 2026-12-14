let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export interface UploadProgressTask {
  id: string;
  label: string;
  percent: number;
  status: 'uploading' | 'done' | 'error';
}

type UploadProgressListener = (tasks: UploadProgressTask[]) => void;

const uploadTasks = new Map<string, UploadProgressTask>();
const uploadListeners = new Set<UploadProgressListener>();

function emitUploadTasks() {
  const snapshot = Array.from(uploadTasks.values());
  uploadListeners.forEach((listener) => listener(snapshot));
}

export function subscribeUploadProgress(listener: UploadProgressListener): () => void {
  uploadListeners.add(listener);
  listener(Array.from(uploadTasks.values()));
  return () => {
    uploadListeners.delete(listener);
  };
}

function updateUploadTask(task: UploadProgressTask) {
  uploadTasks.set(task.id, task);
  emitUploadTasks();
}

function scheduleRemoveUploadTask(id: string, delayMs: number) {
  setTimeout(() => {
    uploadTasks.delete(id);
    emitUploadTasks();
  }, delayMs);
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (
    !headers.has('Content-Type') &&
    !(options.body instanceof FormData) &&
    !(options.body instanceof ArrayBuffer) &&
    !(options.body instanceof Blob)
  ) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const res = await fetch(url, {
    cache: options.cache ?? 'no-store',
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || `Hitilafu imetokea (${res.status})`) as Error & {
      status?: number;
      needsClaim?: boolean;
    };
    err.status = res.status;
    err.needsClaim = Boolean(data?.needsClaim);
    throw err;
  }
  return data as T;
}

export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Imeshindwa kusoma faili.'));
    reader.readAsDataURL(file);
  });
}

async function optimizeImageBlob(file: Blob): Promise<{ blob: Blob; mime: string }> {
  // Fast high-res resize/compress so even multi-hundred-MB or multi-GB photos upload smoothly
  const maxDim = 2200;
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode skipped'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { blob: file, mime: file.type || 'image/jpeg' };

    ctx.drawImage(img, 0, 0, width, height);
    const compressed = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88)
    );
    if (compressed && compressed.size > 0 && compressed.size < file.size) {
      return { blob: compressed, mime: 'image/jpeg' };
    }
    return { blob: file, mime: file.type || 'image/jpeg' };
  } catch {
    return { blob: file, mime: file.type || 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function sendXhrPost<T>(
  url: string,
  body: Document | XMLHttpRequestBodyInit,
  headers: Record<string, string>,
  onUploadRatio: (ratio: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;

    Object.entries(headers).forEach(([k, v]) => {
      xhr.setRequestHeader(k, v);
    });
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
    if (memoryToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${memoryToken}`);
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onUploadRatio(Math.min(1, ev.loaded / ev.total));
      }
    };

    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data as T);
      } else {
        reject(new Error(String(data?.error || `Hitilafu imetokea (${xhr.status})`)));
      }
    };

    xhr.onerror = () => reject(new Error('Tatizo la mtandao wakati wa kupakia faili.'));
    xhr.onabort = () => reject(new Error('Upakiaji umesitishwa.'));
    xhr.send(body);
  });
}

async function uploadFileInChunks(
  file: Blob,
  mimeType: string,
  reportPercent: (pct: number) => void
): Promise<string> {
  const chunkSize = 4 * 1024 * 1024; // 4MB chunks — streams arbitrarily large GB files without memory spikes
  const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));
  const uploadId = `up_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  let finalUrl = '';
  for (let idx = 0; idx < totalChunks; idx++) {
    const start = idx * chunkSize;
    const end = Math.min(file.size, start + chunkSize);
    const slice = file.slice(start, end);

    const data = await sendXhrPost<{ url?: string }>(
      '/api/upload-chunk',
      slice,
      {
        'Content-Type': 'application/octet-stream',
        'X-Upload-Id': uploadId,
        'X-Chunk-Index': String(idx),
        'X-Total-Chunks': String(totalChunks),
        'X-File-Type': mimeType,
      },
      (chunkRatio) => {
        const overall = Math.round(((idx + chunkRatio) / totalChunks) * 95);
        reportPercent(Math.max(1, Math.min(98, overall)));
      }
    );

    if (data?.url) {
      finalUrl = data.url;
    }
  }
  if (!finalUrl) {
    throw new Error('Imeshindwa kukamilisha upakiaji wa faili.');
  }
  return finalUrl;
}

export async function uploadMediaFile(
  file: Blob,
  mimeType?: string,
  onProgress?: (percent: number) => void,
  label?: string
): Promise<string> {
  const taskId = `task_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const rawName = (file as File).name;
  let targetBlob: Blob = file;
  let targetMime = mimeType || file.type || 'application/octet-stream';

  const inferredLabel =
    label ||
    rawName ||
    (targetMime.startsWith('video/')
      ? 'Video'
      : targetMime.startsWith('audio/')
        ? 'Sauti'
        : 'Picha');

  const setProgress = (pct: number, status: UploadProgressTask['status'] = 'uploading') => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    updateUploadTask({
      id: taskId,
      label: inferredLabel,
      percent: clamped,
      status,
    });
    onProgress?.(clamped);
  };

  setProgress(3, 'uploading');

  try {
    if (targetMime.startsWith('image/')) {
      const optimized = await optimizeImageBlob(file);
      targetBlob = optimized.blob;
      targetMime = optimized.mime;
      setProgress(10, 'uploading');
    }

    let uploadedUrl = '';
    if (targetBlob.size >= 4 * 1024 * 1024) {
      uploadedUrl = await uploadFileInChunks(targetBlob, targetMime, (pct) => {
        setProgress(Math.max(10, pct), 'uploading');
      });
    } else {
      const base64Data = await fileToBase64(targetBlob);
      setProgress(18, 'uploading');
      const res = await sendXhrPost<{ url: string }>(
        '/api/upload',
        JSON.stringify({
          mimeType: targetMime,
          base64Data,
        }),
        { 'Content-Type': 'application/json' },
        (ratio) => {
          setProgress(18 + ratio * 79, 'uploading');
        }
      );
      uploadedUrl = res.url;
    }

    setProgress(100, 'done');
    scheduleRemoveUploadTask(taskId, 2600);
    return uploadedUrl;
  } catch (err) {
    updateUploadTask({
      id: taskId,
      label: inferredLabel,
      percent: 0,
      status: 'error',
    });
    scheduleRemoveUploadTask(taskId, 4000);
    throw err;
  }
}

export function formatTzs(amount: number): string {
  return `TZS ${Number(amount || 0).toLocaleString('en-US')}`;
}

export function formatTimeShort(iso: string): string {
  try {
    return new Date(iso).toLocaleString('sw-TZ', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}
