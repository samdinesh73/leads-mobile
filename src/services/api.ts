import type { Lead, LeadsKpis, LeadStatus, User } from '../types/crm';

interface StorageLike {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const memoryStorage = new Map<string, string>();
const fallbackStorage: StorageLike = {
  getItem: async (k) => memoryStorage.get(k) ?? null,
  setItem: async (k, v) => {
    memoryStorage.set(k, v);
  },
  removeItem: async (k) => {
    memoryStorage.delete(k);
  },
};

function getStorage(): StorageLike {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@react-native-async-storage/async-storage');
    if (mod?.default) return mod.default as StorageLike;
  } catch {
    // Fall back to in-memory storage if native AsyncStorage is unavailable
  }
  return fallbackStorage;
}

const TOKEN_KEY = 'leads_mobile_token_v1';
const API_URL_KEY = 'leads_mobile_api_url_v1';
const REC_STORAGE_KEY = 'leads_mobile_recording_storage_v1';

export interface RecordingStorageConfig {
  location: string;
  label: string;
  autoUpload: boolean;
}

const DEFAULT_RECORDING_CONFIG: RecordingStorageConfig = {
  location: 'Recordings/Record/Call',
  label: 'Phone storage > Recordings > Record > Call',
  autoUpload: true,
};

export async function getRecordingStorageConfig(): Promise<RecordingStorageConfig> {
  try {
    const raw = await getStorage().getItem(REC_STORAGE_KEY);
    if (!raw) return DEFAULT_RECORDING_CONFIG;
    const parsed = JSON.parse(raw) as Partial<RecordingStorageConfig>;
    return {
      location: parsed.location || DEFAULT_RECORDING_CONFIG.location,
      label: parsed.label || parsed.location || DEFAULT_RECORDING_CONFIG.label,
      autoUpload:
        typeof parsed.autoUpload === 'boolean' ? parsed.autoUpload : true,
    };
  } catch {
    return DEFAULT_RECORDING_CONFIG;
  }
}

export async function setRecordingStorageConfig(
  config: RecordingStorageConfig
): Promise<RecordingStorageConfig> {
  try {
    await getStorage().setItem(REC_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage write error
  }
  return config;
}

const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:5000/api';

export async function getApiBaseUrl(): Promise<string> {
  try {
    const saved = await getStorage().getItem(API_URL_KEY);
    return saved || DEFAULT_API_URL;
  } catch {
    return DEFAULT_API_URL;
  }
}

export async function setApiBaseUrl(url: string): Promise<string> {
  const cleaned = url.trim().replace(/\/+$/, '');
  try {
    await getStorage().setItem(API_URL_KEY, cleaned);
  } catch {
    // ignore storage write error
  }
  return cleaned;
}

export async function getStoredToken(): Promise<string | null> {
  try {
    return await getStorage().getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function setStoredToken(token: string | null): Promise<void> {
  try {
    if (token) {
      await getStorage().setItem(TOKEN_KEY, token);
    } else {
      await getStorage().removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage write error
  }
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const [baseUrl, token] = await Promise.all([
    getApiBaseUrl(),
    getStoredToken(),
  ]);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.message) msg = data.message;
      else if (data?.error) msg = data.error;
    } catch {
      // ignore non-json errors
    }
    throw new Error(msg);
  }

  return res.json() as Promise<T>;
}

function normalizeAuthUser(raw: Record<string, unknown>): User {
  return {
    id: Number(raw.id),
    name: String(raw.name || ''),
    email: String(raw.email || ''),
    role: raw.role === 'ADMIN' ? 'ADMIN' : 'TELECALLER',
    phone: raw.phone ? String(raw.phone) : null,
  };
}

export async function login(
  email: string,
  password: string
): Promise<{ token: string; user: User }> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}/auth/sign-in/email`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'leads-mobile://app',
    },
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      password,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data?.message || data?.error || `Sign in failed (${res.status})`
    );
  }

  const token = res.headers.get('set-auth-token') || data?.token || '';
  if (!token || !data?.user) {
    throw new Error('Authentication session token missing from server.');
  }

  return {
    token,
    user: normalizeAuthUser(data.user),
  };
}

export async function logout(): Promise<void> {
  const [baseUrl, token] = await Promise.all([
    getApiBaseUrl(),
    getStoredToken(),
  ]);
  if (!token) return;
  await fetch(`${baseUrl}/auth/sign-out`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Origin: 'leads-mobile://app',
    },
    body: JSON.stringify({}),
  }).catch(() => {});
}

export async function fetchMe(): Promise<{ user: User }> {
  const data = await apiRequest<{
    session?: Record<string, unknown> | null;
    user?: (Record<string, unknown> & { isActive?: boolean }) | null;
  }>('/auth/get-session');

  if (!data?.user || data.user.isActive === false) {
    throw new Error('Session is invalid or inactive.');
  }

  return { user: normalizeAuthUser(data.user) };
}

export async function fetchLeads(): Promise<{
  leads: Lead[];
  kpis: LeadsKpis;
}> {
  return apiRequest('/leads');
}

export async function fetchLeadById(leadId: number): Promise<{ lead: Lead }> {
  return apiRequest(`/leads/${leadId}`);
}

export async function logLeadCall(
  leadId: number,
  payload: {
    status: LeadStatus;
    nextFollowUp?: string | null;
    note: string;
    duration?: string;
    callType?: string;
    phoneNumber?: string;
    deviceCallId?: string;
    calledAt?: string;
  }
): Promise<{
  lead: Lead;
  callLogId?: number | null;
  alreadySynced?: boolean;
  updatedExisting?: boolean;
}> {
  return apiRequest(`/leads/${leadId}/calls`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface SyncedCallMeta {
  id: number;
  leadId: number;
  deviceCallId: string;
  recordingPath: string | null;
}

export async function fetchSyncedDeviceIds(): Promise<{
  deviceCallIds: string[];
  syncedCalls: SyncedCallMeta[];
}> {
  return apiRequest('/leads/synced-device-ids');
}

export interface SyncDeviceCallPayload {
  deviceCallId: string;
  phoneNumber: string;
  callType: string;
  duration: string;
  calledAt: string;
  leadId?: number;
  status?: LeadStatus;
  nextFollowUp?: string | null;
  note?: string;
}

export async function syncDeviceCalls(calls: SyncDeviceCallPayload[]): Promise<{
  syncedCount: number;
  skippedDuplicate: number;
  unmatchedCount: number;
  createdLogs?: SyncedCallMeta[];
}> {
  return apiRequest('/leads/sync-device-calls', {
    method: 'POST',
    body: JSON.stringify({ calls }),
  });
}

/**
 * Upload a call recording audio file using XMLHttpRequest.
 * Expo SDK 58 replaces global fetch with expo/fetch, whose FormData converter
 * rejects React Native `{ uri, name, type }` parts with "Unsupported FormDataPart implementation".
 * React Native's XMLHttpRequest delegates to RCTNetworking and streams local file:// URIs natively.
 */
export async function uploadCallRecording(
  callLogId: number,
  file: { uri: string; name: string; mimeType?: string }
): Promise<{ callLogId: number; recordingPath: string }> {
  const [baseUrl, token] = await Promise.all([
    getApiBaseUrl(),
    getStoredToken(),
  ]);

  const formData = new FormData();
  formData.append('recording', {
    uri: file.uri,
    name: file.name || 'call-recording.m4a',
    type: file.mimeType || 'audio/mp4',
  } as unknown as Blob);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${baseUrl}/leads/calls/${callLogId}/recording`);
    xhr.timeout = 120000;

    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = xhr.responseText ? (JSON.parse(xhr.responseText) as Record<string, unknown>) : {};
      } catch {
        data = {};
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data as { callLogId: number; recordingPath: string });
        return;
      }

      const msg =
        (typeof data.error === 'string' && data.error) ||
        (typeof data.message === 'string' && data.message) ||
        `Recording upload failed (${xhr.status})`;
      reject(new Error(msg));
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading recording.'));
    };

    xhr.ontimeout = () => {
      reject(new Error('Recording upload timed out.'));
    };

    xhr.send(formData);
  });
}
