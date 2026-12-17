import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  type DeviceCallRecord,
  findMatchingRecording,
  getRecentDeviceCalls,
  hasCallLogPermission,
  isNativeCallLogAvailable,
  pickAudioFile,
  requestAudioPermission,
  requestCallPermissions,
} from '../../modules/leads-call-log';
import {
  fetchSyncedDeviceIds,
  getRecordingStorageConfig,
  type SyncedCallMeta,
  syncDeviceCalls,
  uploadCallRecording,
} from '../services/api';
import type { Lead } from '../types/crm';
import { BRAND, RADIUS } from '../theme/colors';
import { formatShortDateTime, normalizePhoneTail } from '../utils/phone';
import { DispositionModal } from '../components/DispositionModal';

interface MatchedCallItem {
  call: DeviceCallRecord;
  lead: Lead | null;
  synced: boolean;
}

interface CallSyncScreenProps {
  leads: Lead[];
  onRefreshLeads: () => Promise<void>;
}

export function CallSyncScreen({ leads, onRefreshLeads }: CallSyncScreenProps) {
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [deviceCalls, setDeviceCalls] = useState<DeviceCallRecord[]>([]);
  const [syncedIds, setSyncedIds] = useState<Set<string>>(new Set());
  const [syncedMap, setSyncedMap] = useState<Map<string, SyncedCallMeta>>(
    new Map()
  );
  const [uploadingCallId, setUploadingCallId] = useState<string | null>(null);

  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [selectedCall, setSelectedCall] = useState<DeviceCallRecord | null>(
    null
  );

  const nativeAvailable = isNativeCallLogAvailable();

  const leadByTail = useMemo(() => {
    const map = new Map<string, Lead>();
    for (const l of leads) {
      const tail = normalizePhoneTail(l.phone);
      if (tail && !map.has(tail)) {
        map.set(tail, l);
      }
    }
    return map;
  }, [leads]);

  const scanPhoneCallLogs = useCallback(async () => {
    setScanning(true);
    try {
      const hasPerm = await hasCallLogPermission();
      setPermissionGranted(hasPerm);

      const syncedRes = await fetchSyncedDeviceIds();
      setSyncedIds(new Set(syncedRes.deviceCallIds));
      const map = new Map<string, SyncedCallMeta>();
      for (const s of syncedRes.syncedCalls || []) {
        if (s.deviceCallId) map.set(s.deviceCallId, s);
      }
      setSyncedMap(map);

      if (hasPerm && nativeAvailable) {
        const calls = await getRecentDeviceCalls(80);
        setDeviceCalls(calls);
      }
    } catch (err) {
      Alert.alert(
        'Scan Error',
        err instanceof Error ? err.message : 'Unable to read phone call logs.'
      );
    } finally {
      setScanning(false);
    }
  }, [nativeAvailable]);

  useEffect(() => {
    scanPhoneCallLogs();
  }, [scanPhoneCallLogs]);

  async function handleRequestPermission() {
    const granted = await requestCallPermissions();
    setPermissionGranted(granted);
    if (granted) {
      await scanPhoneCallLogs();
    } else {
      Alert.alert(
        'Permission Needed',
        'Please allow Call Log & Phone permissions in Android Settings so Leads Call Tracker can auto-read call duration.'
      );
    }
  }

  const matchedItems: MatchedCallItem[] = useMemo(() => {
    return deviceCalls.map((call) => {
      const tail = normalizePhoneTail(call.phoneNumber);
      const lead = tail ? leadByTail.get(tail) || null : null;
      return {
        call,
        lead,
        synced: syncedIds.has(call.deviceCallId),
      };
    });
  }, [deviceCalls, leadByTail, syncedIds]);

  const pendingMatchedCalls = useMemo(
    () => matchedItems.filter((item) => item.lead && !item.synced),
    [matchedItems]
  );

  async function handleAutoSyncAll() {
    if (pendingMatchedCalls.length === 0) return;
    setSyncingAll(true);
    try {
      const payload = pendingMatchedCalls.map((item) => ({
        deviceCallId: item.call.deviceCallId,
        phoneNumber: item.call.phoneNumber,
        callType: item.call.callType,
        duration: item.call.durationFormatted,
        calledAt: item.call.calledAtIso,
        leadId: item.lead?.id,
      }));

      const res = await syncDeviceCalls(payload);

      let recUploaded = 0;
      const storageCfg = await getRecordingStorageConfig();
      if (storageCfg.autoUpload && res.createdLogs && res.createdLogs.length > 0) {
        await requestAudioPermission();
        for (const created of res.createdLogs) {
          if (!created.deviceCallId || created.recordingPath) continue;
          const matchedItem = pendingMatchedCalls.find(
            (m) => m.call.deviceCallId === created.deviceCallId
          );
          if (!matchedItem) continue;
          try {
            const rec = await findMatchingRecording(
              matchedItem.call.phoneNumber,
              matchedItem.call.timestampMs,
              storageCfg.location
            );
            if (rec) {
              await uploadCallRecording(created.id, rec);
              recUploaded++;
            }
          } catch {
            // continue syncing remaining recordings
          }
        }
      }

      Alert.alert(
        'Sync Complete',
        `Synced ${res.syncedCount} call(s) and uploaded ${recUploaded} recording(s) to Leads CRM.${
          res.skippedDuplicate > 0
            ? ` (${res.skippedDuplicate} already synced)`
            : ''
        }`
      );
      await onRefreshLeads();
      await scanPhoneCallLogs();
    } catch (err) {
      Alert.alert(
        'Sync Error',
        err instanceof Error ? err.message : 'Failed to batch sync calls.'
      );
    } finally {
      setSyncingAll(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.banner}>
        <Text style={styles.bannerEyebrow}>DEVICE CALL MONITOR</Text>
        <Text style={styles.bannerTitle}>Android Call Log Auto-Sync</Text>
        <Text style={styles.bannerSub}>
          Automatically matches calls on your phone against assigned leads
          and syncs exact duration, timestamps, and recordings to Admin.
        </Text>

        {!nativeAvailable && (
          <View style={styles.warnBox}>
            <Text style={styles.warnText}>
              Native Android Call Log module requires an Android APK / Dev Build
              (not Expo Go).
            </Text>
          </View>
        )}

        <View style={styles.bannerActions}>
          {!permissionGranted && nativeAvailable ? (
            <TouchableOpacity
              style={styles.permBtn}
              onPress={handleRequestPermission}
            >
              <Text style={styles.permBtnText}>Allow Call Log Access</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.scanBtn}
              onPress={scanPhoneCallLogs}
              disabled={scanning}
            >
              {scanning ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <Text style={styles.scanBtnText}>Scan Phone Call Log</Text>
              )}
            </TouchableOpacity>
          )}

          {pendingMatchedCalls.length > 0 && (
            <TouchableOpacity
              style={styles.syncAllBtn}
              onPress={handleAutoSyncAll}
              disabled={syncingAll}
            >
              {syncingAll ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <Text style={styles.syncAllText}>
                  Auto-Sync Pending ({pendingMatchedCalls.length})
                </Text>
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>

      <FlatList
        data={matchedItems}
        keyExtractor={(item) => item.call.deviceCallId}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No device calls scanned yet</Text>
            <Text style={styles.emptySub}>
              Tap &ldquo;Scan Phone Call Log&rdquo; after granting Call Log
              permission on your Android device.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const { call, lead, synced } = item;
          return (
            <View
              style={[
                styles.card,
                lead && !synced ? styles.cardMatchedPending : null,
              ]}
            >
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.leadName}>
                    {lead
                      ? lead.name
                      : call.cachedName || 'Unmatched Phone Number'}
                  </Text>
                  <Text style={styles.phoneText}>
                    {call.phoneNumber || 'Unknown'} ·{' '}
                    {formatShortDateTime(call.calledAtIso)}
                  </Text>
                </View>
                <View
                  style={[
                    styles.typeBadge,
                    synced
                      ? styles.badgeSynced
                      : lead
                      ? styles.badgePending
                      : styles.badgeUnmatched,
                  ]}
                >
                  <Text
                    style={[
                      styles.badgeText,
                      synced
                        ? { color: BRAND.secondary }
                        : lead
                        ? { color: BRAND.primary }
                        : { color: BRAND.inkMuted },
                    ]}
                  >
                    {synced
                      ? 'Synced'
                      : lead
                      ? 'Ready to Sync'
                      : 'Not in Leads'}
                  </Text>
                </View>
              </View>

              <View style={styles.metaRow}>
                <Text style={styles.metaChip}>Type: {call.callType}</Text>
                <Text style={styles.metaChip}>
                  Duration: {call.durationFormatted} ({call.durationSeconds}s)
                </Text>
              </View>

              {lead && !synced && (
                <TouchableOpacity
                  style={styles.logOneBtn}
                  onPress={() => {
                    setSelectedLead(lead);
                    setSelectedCall(call);
                  }}
                >
                  <Text style={styles.logOneText}>
                    Add Status &amp; Note → Sync to CRM
                  </Text>
                </TouchableOpacity>
              )}

              {lead &&
                synced &&
                (() => {
                  const syncedMeta = syncedMap.get(call.deviceCallId);
                  if (!syncedMeta) return null;
                  if (syncedMeta.recordingPath) {
                    return (
                      <Text style={styles.recDoneText}>
                        Audio Uploaded: {syncedMeta.recordingPath}
                      </Text>
                    );
                  }
                  const isUp = uploadingCallId === call.deviceCallId;
                  return (
                    <TouchableOpacity
                      style={styles.uploadRecBtn}
                      disabled={isUp}
                      onPress={async () => {
                        setUploadingCallId(call.deviceCallId);
                        try {
                          await requestAudioPermission();
                          const cfg = await getRecordingStorageConfig();
                          let file = await findMatchingRecording(
                            call.phoneNumber,
                            call.timestampMs,
                            cfg.location
                          );
                          if (!file) {
                            file = await pickAudioFile();
                          }
                          if (!file) {
                            Alert.alert(
                              'No Recording Selected',
                              'No matching audio file was found in the configured folder and none was selected.'
                            );
                            return;
                          }
                          await uploadCallRecording(syncedMeta.id, file);
                          Alert.alert(
                            'Recording Uploaded',
                            `Uploaded ${file.name} to Leads CRM.`
                          );
                          await onRefreshLeads();
                          await scanPhoneCallLogs();
                        } catch (err) {
                          Alert.alert(
                            'Upload Failed',
                            err instanceof Error
                              ? err.message
                              : 'Unable to upload recording.'
                          );
                        } finally {
                          setUploadingCallId(null);
                        }
                      }}
                    >
                      <Text style={styles.uploadRecText}>
                        {isUp
                          ? 'Uploading Audio...'
                          : 'Attach / Upload Recording Audio'}
                      </Text>
                    </TouchableOpacity>
                  );
                })()}
            </View>
          );
        }}
      />

      <DispositionModal
        visible={Boolean(selectedLead)}
        lead={selectedLead}
        detectedCall={selectedCall}
        onClose={() => {
          setSelectedLead(null);
          setSelectedCall(null);
        }}
        onSaved={async () => {
          await onRefreshLeads();
          await scanPhoneCallLogs();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 12,
  },
  banner: {
    backgroundColor: BRAND.card,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: BRAND.border,
    borderTopWidth: 3,
    borderTopColor: BRAND.primary,
    padding: 15,
    marginBottom: 12,
  },
  bannerEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    color: BRAND.secondary,
    letterSpacing: 0.6,
    marginBottom: 3,
  },
  bannerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: BRAND.inkPrimary,
  },
  bannerSub: {
    fontSize: 12,
    color: BRAND.inkMuted,
    marginTop: 4,
    lineHeight: 17,
  },
  warnBox: {
    marginTop: 10,
    backgroundColor: BRAND.warningBg,
    borderColor: BRAND.warningBorder,
    borderWidth: 1,
    borderRadius: RADIUS.control,
    padding: 10,
  },
  warnText: {
    fontSize: 11,
    color: BRAND.warningText,
    lineHeight: 16,
  },
  bannerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  permBtn: {
    backgroundColor: BRAND.primary,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: RADIUS.control,
  },
  permBtnText: {
    color: '#ffffff',
    fontWeight: '600',
    fontSize: 12,
  },
  scanBtn: {
    backgroundColor: BRAND.primary,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: RADIUS.control,
  },
  scanBtnText: {
    color: '#ffffff',
    fontWeight: '600',
    fontSize: 12,
  },
  syncAllBtn: {
    backgroundColor: BRAND.secondary,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: RADIUS.control,
  },
  syncAllText: {
    color: '#ffffff',
    fontWeight: '600',
    fontSize: 12,
  },
  card: {
    backgroundColor: BRAND.card,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: BRAND.border,
    padding: 13,
    marginBottom: 10,
  },
  cardMatchedPending: {
    borderLeftWidth: 3,
    borderLeftColor: BRAND.primary,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  leadName: {
    fontSize: 14,
    fontWeight: '600',
    color: BRAND.inkPrimary,
  },
  phoneText: {
    fontSize: 12,
    color: BRAND.inkSubtle,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  typeBadge: {
    borderRadius: RADIUS.control,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeSynced: {
    backgroundColor: BRAND.secondaryBg,
    borderColor: BRAND.secondaryBorder,
  },
  badgePending: {
    backgroundColor: BRAND.primaryTint,
    borderColor: BRAND.borderStrong,
  },
  badgeUnmatched: {
    backgroundColor: BRAND.surfaceSubtle,
    borderColor: BRAND.border,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  metaRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  metaChip: {
    fontSize: 11,
    fontWeight: '600',
    color: BRAND.inkSecondary,
    backgroundColor: BRAND.surfaceSubtle,
    borderWidth: 1,
    borderColor: BRAND.divider,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.control,
    fontVariant: ['tabular-nums'],
  },
  logOneBtn: {
    marginTop: 10,
    backgroundColor: BRAND.primary,
    borderRadius: RADIUS.control,
    paddingVertical: 9,
    alignItems: 'center',
  },
  logOneText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  uploadRecBtn: {
    marginTop: 10,
    backgroundColor: BRAND.surfaceSubtle,
    borderWidth: 1,
    borderColor: BRAND.borderStrong,
    borderRadius: RADIUS.control,
    paddingVertical: 9,
    alignItems: 'center',
  },
  uploadRecText: {
    color: BRAND.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  recDoneText: {
    marginTop: 8,
    fontSize: 11,
    fontWeight: '600',
    color: BRAND.secondary,
  },
  emptyBox: {
    backgroundColor: BRAND.card,
    borderWidth: 1,
    borderColor: BRAND.border,
    borderRadius: RADIUS.card,
    padding: 32,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: BRAND.inkPrimary,
  },
  emptySub: {
    fontSize: 12,
    color: BRAND.inkMuted,
    textAlign: 'center',
    marginTop: 4,
  },
});
