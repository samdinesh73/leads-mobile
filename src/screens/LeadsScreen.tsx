import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  type DeviceCallRecord,
  findMatchingRecording,
  getLatestCallForNumber,
  openPhoneDialer,
  requestCallPermissions,
} from '../../modules/leads-call-log';
import {
  getRecordingStorageConfig,
  syncDeviceCalls,
  uploadCallRecording,
} from '../services/api';
import type { Lead, LeadsKpis } from '../types/crm';
import { BRAND, RADIUS } from '../theme/colors';
import {
  formatShortDateTime,
  isTodayIso,
  STATUS_META,
} from '../utils/phone';
import { LeadDetailModal } from '../components/LeadDetailModal';
import { DispositionModal } from '../components/DispositionModal';

type QueueTab = 'PRIORITY' | 'TODAY' | 'NEW' | 'ALL';

interface LeadsScreenProps {
  leads: Lead[];
  kpis: LeadsKpis;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
}

export function LeadsScreen({
  leads,
  kpis,
  refreshing,
  onRefresh,
}: LeadsScreenProps) {
  const [tab, setTab] = useState<QueueTab>('PRIORITY');
  const [search, setSearch] = useState('');
  const [detailLead, setDetailLead] = useState<Lead | null>(null);

  const [dispositionLead, setDispositionLead] = useState<Lead | null>(null);
  const [detectedCall, setDetectedCall] = useState<DeviceCallRecord | null>(
    null
  );
  const [autoUploadedName, setAutoUploadedName] = useState<string | null>(null);

  // Track active outbound call so returning to app auto-reads Android Call Log
  const pendingDialRef = useRef<{ lead: Lead; startedAt: number } | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener('change', async (nextState) => {
      if (nextState === 'active' && pendingDialRef.current) {
        const { lead, startedAt } = pendingDialRef.current;
        pendingDialRef.current = null;

        const wait = (ms: number) =>
          new Promise((resolve) => setTimeout(resolve, ms));

        // Retry reading Android CallLog.Calls (some devices commit after 1-2s)
        let record: DeviceCallRecord | null = null;
        for (const delay of [1000, 1500]) {
          await wait(delay);
          try {
            record = await getLatestCallForNumber(lead.phone, startedAt);
            if (record) break;
          } catch {
            record = null;
          }
        }

        // Immediately persist call metadata + auto-upload matching audio recording
        let uploadedRecordingName: string | null = null;
        if (record) {
          try {
            const syncRes = await syncDeviceCalls([
              {
                deviceCallId: record.deviceCallId,
                phoneNumber: record.phoneNumber || lead.phone,
                callType: record.callType,
                duration: record.durationFormatted,
                calledAt: record.calledAtIso,
                leadId: lead.id,
              },
            ]);
            const callLogId = syncRes.createdLogs?.[0]?.id;
            const storageCfg = await getRecordingStorageConfig();

            if (callLogId && storageCfg.autoUpload) {
              // Give system dialer 1s to finish flushing .m4a file
              await wait(1000);
              const matchedRec = await findMatchingRecording(
                lead.phone,
                record.timestampMs,
                storageCfg.location
              );
              if (matchedRec) {
                await uploadCallRecording(callLogId, matchedRec);
                uploadedRecordingName = matchedRec.name;
              }
            }

            onRefresh().catch(() => {});
          } catch {
            // DispositionModal below still allows manual/retry sync
          }
        }

        setAutoUploadedName(uploadedRecordingName);
        setDetectedCall(record);
        setDispositionLead(lead);
      }
    });

    return () => sub.remove();
  }, [onRefresh]);

  async function handleCallAndTrack(lead: Lead) {
    await requestCallPermissions();
    pendingDialRef.current = {
      lead,
      startedAt: Date.now(),
    };
    await openPhoneDialer(lead.phone);
  }

  const filteredLeads = useMemo(() => {
    const q = search.toLowerCase().trim();
    return leads.filter((l) => {
      if (q) {
        const matched =
          l.name.toLowerCase().includes(q) ||
          l.phone.toLowerCase().includes(q) ||
          (l.email && l.email.toLowerCase().includes(q)) ||
          l.propertyInterest.toLowerCase().includes(q) ||
          l.location.toLowerCase().includes(q);
        if (!matched) return false;
      }

      if (tab === 'PRIORITY') {
        return l.status !== 'CLOSED' && l.status !== 'NOT_INTERESTED';
      }
      if (tab === 'TODAY') {
        return isTodayIso(l.nextFollowUp) && l.status !== 'CLOSED';
      }
      if (tab === 'NEW') {
        return l.status === 'NEW';
      }
      return true;
    });
  }, [leads, search, tab]);

  return (
    <View style={styles.container}>
      {/* Unified Divided KPI Strip */}
      <View style={styles.statsBar}>
        <View style={[styles.statCell, styles.statCellBorder]}>
          <Text style={[styles.statVal, { color: BRAND.warningText }]}>
            {kpis.dueToday ?? 0}
          </Text>
          <Text style={styles.statLabel}>DUE TODAY</Text>
        </View>
        <View style={[styles.statCell, styles.statCellBorder]}>
          <Text style={[styles.statVal, { color: BRAND.primary }]}>
            {kpis.newLeads ?? leads.filter((l) => l.status === 'NEW').length}
          </Text>
          <Text style={styles.statLabel}>FRESH</Text>
        </View>
        <View style={styles.statCell}>
          <Text style={[styles.statVal, { color: BRAND.secondary }]}>
            {kpis.callsToday ?? 0}
          </Text>
          <Text style={styles.statLabel}>CALLS TODAY</Text>
        </View>
      </View>

      {/* Underlined Filter Tabs */}
      <View style={styles.tabsRow}>
        {(
          [
            { key: 'PRIORITY', label: 'Priority' },
            { key: 'TODAY', label: 'Due Today' },
            { key: 'NEW', label: 'New' },
            { key: 'ALL', label: 'All' },
          ] as { key: QueueTab; label: string }[]
        ).map((t) => (
          <TouchableOpacity
            key={t.key}
            style={[styles.tabItem, tab === t.key && styles.tabItemActive]}
            onPress={() => setTab(t.key)}
          >
            <Text
              style={[
                styles.tabText,
                tab === t.key && styles.tabTextActive,
              ]}
            >
              {t.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <TextInput
        style={styles.searchInput}
        value={search}
        onChangeText={setSearch}
        placeholder="Search name, phone, location..."
        placeholderTextColor={BRAND.inkPlaceholder}
      />

      <FlatList
        data={filteredLeads}
        keyExtractor={(item) => String(item.id)}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[BRAND.primary]}
          />
        }
        contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No leads in this queue</Text>
            <Text style={styles.emptySub}>
              Pull down to refresh or switch tabs above.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const meta = STATUS_META[item.status] || STATUS_META.NEW;
          const latest = item.callLogs?.[0];
          const dueToday = isTodayIso(item.nextFollowUp);

          return (
            <TouchableOpacity
              activeOpacity={0.85}
              style={[styles.card, dueToday && styles.cardDueToday]}
              onPress={() => setDetailLead(item)}
            >
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardName}>{item.name}</Text>
                  <Text style={styles.cardPhone}>
                    {item.phone} · {item.source}
                  </Text>
                </View>
                <View
                  style={[
                    styles.statusBadge,
                    {
                      backgroundColor: meta.bg,
                      borderColor: meta.border,
                    },
                  ]}
                >
                  <View
                    style={[styles.statusDot, { backgroundColor: meta.dot }]}
                  />
                  <Text style={[styles.statusText, { color: meta.text }]}>
                    {meta.label}
                  </Text>
                </View>
              </View>

              <Text style={styles.cardMeta}>
                {item.propertyInterest} ·{' '}
                <Text style={{ color: BRAND.secondary, fontWeight: '700' }}>
                  {item.budget}
                </Text>{' '}
                · {item.location}
              </Text>

              {item.nextFollowUp ? (
                <View
                  style={[
                    styles.followUpStrip,
                    dueToday && styles.followUpStripDue,
                  ]}
                >
                  <Text
                    style={[
                      styles.followUpText,
                      dueToday && { color: BRAND.warningText },
                    ]}
                  >
                    {dueToday ? 'Due Today: ' : 'Scheduled: '}
                    {formatShortDateTime(item.nextFollowUp)}
                  </Text>
                </View>
              ) : null}

              {latest ? (
                <Text style={styles.lastNote} numberOfLines={2}>
                  Last note: &ldquo;{latest.note}&rdquo;
                </Text>
              ) : null}

              <View style={styles.cardActions}>
                <TouchableOpacity
                  style={styles.logManualBtn}
                  onPress={() => {
                    setDetectedCall(null);
                    setDispositionLead(item);
                  }}
                >
                  <Text style={styles.logManualText}>
                    Log Note ({item.callLogs.length})
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.callBtn}
                  onPress={() => handleCallAndTrack(item)}
                >
                  <Text style={styles.callBtnText}>Call &amp; Auto-Track</Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      <LeadDetailModal
        lead={detailLead}
        onClose={() => setDetailLead(null)}
        onCallAndLog={handleCallAndTrack}
      />

      <DispositionModal
        visible={Boolean(dispositionLead)}
        lead={dispositionLead}
        detectedCall={detectedCall}
        autoUploadedRecordingName={autoUploadedName}
        onClose={() => {
          setDispositionLead(null);
          setDetectedCall(null);
          setAutoUploadedName(null);
        }}
        onSaved={onRefresh}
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
  statsBar: {
    flexDirection: 'row',
    backgroundColor: BRAND.card,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: BRAND.border,
    borderTopWidth: 3,
    borderTopColor: BRAND.primary,
    marginBottom: 10,
  },
  statCell: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  statCellBorder: {
    borderRightWidth: 1,
    borderRightColor: BRAND.divider,
  },
  statVal: {
    fontSize: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: BRAND.inkMuted,
    letterSpacing: 0.4,
    marginTop: 2,
  },
  tabsRow: {
    flexDirection: 'row',
    backgroundColor: BRAND.card,
    borderWidth: 1,
    borderColor: BRAND.border,
    borderRadius: RADIUS.card,
    paddingHorizontal: 8,
    marginBottom: 10,
  },
  tabItem: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: BRAND.primary,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '500',
    color: BRAND.inkSubtle,
  },
  tabTextActive: {
    color: BRAND.primary,
    fontWeight: '700',
  },
  searchInput: {
    backgroundColor: BRAND.card,
    borderWidth: 1,
    borderColor: BRAND.borderStrong,
    borderRadius: RADIUS.control,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: BRAND.inkPrimary,
    marginBottom: 10,
  },
  card: {
    backgroundColor: BRAND.card,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: BRAND.border,
    padding: 13,
    marginBottom: 10,
  },
  cardDueToday: {
    borderLeftWidth: 3,
    borderLeftColor: BRAND.primary,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  cardName: {
    fontSize: 15,
    fontWeight: '600',
    color: BRAND.inkPrimary,
  },
  cardPhone: {
    fontSize: 12,
    color: BRAND.inkSubtle,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: RADIUS.control,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
  },
  cardMeta: {
    fontSize: 12,
    color: BRAND.inkSecondary,
    marginTop: 8,
  },
  followUpStrip: {
    marginTop: 7,
    backgroundColor: BRAND.surfaceSubtle,
    borderWidth: 1,
    borderColor: BRAND.divider,
    borderRadius: RADIUS.control,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  followUpStripDue: {
    backgroundColor: BRAND.warningBg,
    borderColor: BRAND.warningBorder,
  },
  followUpText: {
    fontSize: 11,
    fontWeight: '600',
    color: BRAND.inkSubtle,
    fontVariant: ['tabular-nums'],
  },
  lastNote: {
    fontSize: 11,
    color: BRAND.inkSubtle,
    marginTop: 7,
    backgroundColor: BRAND.surfaceSubtle,
    borderWidth: 1,
    borderColor: BRAND.divider,
    padding: 8,
    borderRadius: RADIUS.control,
  },
  cardActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 11,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: BRAND.divider,
  },
  logManualBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADIUS.control,
    backgroundColor: BRAND.card,
    borderWidth: 1,
    borderColor: BRAND.borderStrong,
  },
  logManualText: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.inkSecondary,
  },
  callBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: RADIUS.control,
    backgroundColor: BRAND.secondary,
    alignItems: 'center',
  },
  callBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#ffffff',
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
    marginTop: 4,
  },
});
