export const API_BASE = new URL('api/', document.baseURI).href;

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, new URL(path, API_BASE).href, true);
    xhr.withCredentials = true;
    const isForm = body instanceof FormData;
    if (body !== undefined && !isForm) {
      xhr.setRequestHeader('Content-Type', 'application/json; charset=utf-8');
    }
    xhr.onload = () => {
      let data: unknown = null;
      if (xhr.responseText) {
        try {
          data = JSON.parse(xhr.responseText);
        } catch {
          data = null;
        }
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data as T);
      } else {
        const message =
          data && typeof data === 'object' && 'error' in data
            ? String((data as { error: unknown }).error)
            : `请求失败 (${xhr.status})`;
        reject(new ApiError(xhr.status, message));
      }
    };
    xhr.onerror = () => reject(new ApiError(0, '网络错误，无法连接后端'));
    xhr.send(isForm ? (body as FormData) : body !== undefined ? JSON.stringify(body) : null);
  });
}

export interface UserInfo {
  username: string;
}

export interface AttachmentMeta {
  id: string;
  name: string;
  size: number;
  mime: string;
}

export const api = {
  me: () => request<{ user: UserInfo }>('GET', 'auth/me'),
  login: (username: string, password: string) =>
    request<{ user: UserInfo }>('POST', 'auth/login', { username, password }),
  logout: () => request<{ ok: boolean }>('POST', 'auth/logout'),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('POST', 'auth/password', { currentPassword, newPassword }),
  getState: () => request<unknown>('GET', 'state'),
  saveState: (state: unknown) => request<{ ok: boolean }>('PUT', 'state', state),
  uploadAttachment: (file: File) => {
    const form = new FormData();
    form.append('file', file, file.name);
    return request<AttachmentMeta>('POST', 'attachments', form);
  },
};

export function attachmentUrl(id: string): string {
  return new URL(`attachments/${id}`, API_BASE).href;
}
