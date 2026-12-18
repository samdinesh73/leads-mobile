import { Linking, type Permission, PermissionsAndroid, Platform } from 'react-native';

export interface DeviceCallRecord {
  deviceCallId: string;
  phoneNumber: string;
  cachedName?: string | null;
  callType:
    | 'OUTGOING'
    | 'INCOMING'
    | 'MISSED'
    | 'REJECTED'
    | 'VOICEMAIL'
    | 'UNKNOWN';
  durationSeconds: number;
  durationFormatted: string;
  timestampMs: number;
  calledAtIso: string;
}

export interface PickedFolderResult {
  uri: string;
  name: string;
}

export interface RecordingFileCandidate {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
  lastModifiedMs?: number;
}

interface NativeLeadsCallLog {
  hasCallLogPermission(): boolean;
  getRecentCalls(limit: number): Promise<DeviceCallRecord[]>;
  getLatestCallForNumber(
    phoneNumber: string,
    sinceTimestampMs: number
  ): Promise<DeviceCallRecord | null>;
  openDialer(phoneNumber: string): Promise<boolean>;
  pickRecordingFolder(): Promise<PickedFolderResult | null>;
  pickAudioFile(): Promise<RecordingFileCandidate | null>;
  listRecordingsInLocation(
    location: string,
    limit: number
  ): Promise<RecordingFileCandidate[]>;
  findMatchingRecording(
    phoneNumber: string,
    callTimestampMs: number,
    location: string
  ): Promise<RecordingFileCandidate | null>;
  prepareRecordingForUpload(
    sourceUriOrPath: string
  ): Promise<RecordingFileCandidate>;
}

let nativeModule: NativeLeadsCallLog | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const core = require('expo-modules-core') as {
    requireOptionalNativeModule?: <T>(name: string) => T | null;
  };
  if (typeof core?.requireOptionalNativeModule === 'function') {
    nativeModule = core.requireOptionalNativeModule<NativeLeadsCallLog>('LeadsCallLog');
  }
} catch {
  nativeModule = null;
}

export function isNativeCallLogAvailable(): boolean {
  return Platform.OS === 'android' && Boolean(nativeModule);
}

export async function requestCallPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const perms: Permission[] = [
      PermissionsAndroid.PERMISSIONS.READ_CALL_LOG,
      PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE,
      PermissionsAndroid.PERMISSIONS.CALL_PHONE,
    ];
    if (Number(Platform.Version) >= 33) {
      perms.push('android.permission.READ_MEDIA_AUDIO' as Permission);
    } else {
      perms.push(PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE);
    }
    const results = await PermissionsAndroid.requestMultiple(perms);
    return (
      results[PermissionsAndroid.PERMISSIONS.READ_CALL_LOG] ===
      PermissionsAndroid.RESULTS.GRANTED
    );
  } catch {
    return false;
  }
}

export async function requestAudioPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const perm =
      Number(Platform.Version) >= 33
        ? ('android.permission.READ_MEDIA_AUDIO' as never)
        : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;
    const res = await PermissionsAndroid.request(perm);
    return res === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

export async function hasCallLogPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    if (nativeModule) {
      return nativeModule.hasCallLogPermission();
    }
    return await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.READ_CALL_LOG
    );
  } catch {
    return false;
  }
}

export async function getRecentDeviceCalls(
  limit = 60
): Promise<DeviceCallRecord[]> {
  if (!nativeModule) return [];
  return nativeModule.getRecentCalls(limit);
}

export async function getLatestCallForNumber(
  phoneNumber: string,
  sinceTimestampMs: number
): Promise<DeviceCallRecord | null> {
  if (!nativeModule) return null;
  return nativeModule.getLatestCallForNumber(phoneNumber, sinceTimestampMs);
}

export async function openPhoneDialer(phoneNumber: string): Promise<void> {
  const cleaned = phoneNumber.replace(/[^+\d]/g, '');
  if (nativeModule) {
    await nativeModule.openDialer(cleaned);
    return;
  }
  await Linking.openURL(`tel:${cleaned}`);
}

export async function pickRecordingFolder(): Promise<PickedFolderResult | null> {
  if (!nativeModule) return null;
  return nativeModule.pickRecordingFolder();
}

export async function pickAudioFile(): Promise<RecordingFileCandidate | null> {
  if (!nativeModule) return null;
  return nativeModule.pickAudioFile();
}

export async function listRecordingsInLocation(
  location: string,
  limit = 40
): Promise<RecordingFileCandidate[]> {
  if (!nativeModule) return [];
  return nativeModule.listRecordingsInLocation(location, limit);
}

export async function findMatchingRecording(
  phoneNumber: string,
  callTimestampMs: number,
  location: string
): Promise<RecordingFileCandidate | null> {
  if (!nativeModule) return null;
  return nativeModule.findMatchingRecording(
    phoneNumber,
    callTimestampMs,
    location
  );
}

export async function prepareRecordingForUpload(
  sourceUriOrPath: string
): Promise<RecordingFileCandidate | null> {
  if (!nativeModule) return null;
  return nativeModule.prepareRecordingForUpload(sourceUriOrPath);
}
