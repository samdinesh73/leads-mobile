import React from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { Lead } from '../types/crm';
import { BRAND, RADIUS } from '../theme/colors';
import { formatShortDateTime, STATUS_META } from '../utils/phone';

interface LeadDetailModalProps {
  lead: Lead | null;
  onClose: () => void;
  onCallAndLog: (lead: Lead) => void;
}

export function LeadDetailModal({
  lead,
  onClose,
  onCallAndLog,
}: LeadDetailModalProps) {
  if (!lead) return null;
  const statusMeta = STATUS_META[lead.status] || STATUS_META.NEW;

  return (
    <Modal
      visible={Boolean(lead)}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.code}>
                {lead.leadCode} · {lead.source}
              </Text>
              <Text style={styles.name}>{lead.name}</Text>
              <View style={styles.badgeRow}>
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: statusMeta.bg,
                      borderColor: statusMeta.border,
                    },
                  ]}
                >
                  <View
                    style={[styles.statusDot, { backgroundColor: statusMeta.dot }]}
                  />
                  <Text style={[styles.statusText, { color: statusMeta.text }]}>
                    {statusMeta.label}
                  </Text>
                </View>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body}>
            <View style={styles.infoCard}>
              <Text style={styles.infoLabel}>Phone</Text>
              <Text style={styles.infoValue}>{lead.phone}</Text>
              {lead.email ? (
                <>
                  <Text style={[styles.infoLabel, { marginTop: 8 }]}>Email</Text>
                  <Text style={styles.infoEmail}>{lead.email}</Text>
                </>
              ) : null}
            </View>

            <View style={styles.grid}>
              <View style={styles.gridBox}>
                <Text style={styles.infoLabel}>Interest / Requirement</Text>
                <Text style={styles.gridVal}>{lead.propertyInterest}</Text>
              </View>
              <View style={styles.gridBox}>
                <Text style={styles.infoLabel}>Budget</Text>
                <Text style={[styles.gridVal, { color: BRAND.secondary }]}>
                  {lead.budget}
                </Text>
              </View>
              <View style={styles.gridBox}>
                <Text style={styles.infoLabel}>Location</Text>
                <Text style={styles.gridVal}>{lead.location}</Text>
              </View>
              <View style={styles.gridBox}>
                <Text style={styles.infoLabel}>Next Follow-up</Text>
                <Text style={styles.gridVal}>
                  {lead.nextFollowUp
                    ? formatShortDateTime(lead.nextFollowUp)
                    : 'Not scheduled'}
                </Text>
              </View>
            </View>

            {Array.isArray(lead.extraData) && lead.extraData.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  Imported CSV Fields ({lead.extraData.length})
                </Text>
                {lead.extraData.map((item, idx) => (
                  <View key={`${item.key}-${idx}`} style={styles.extraRow}>
                    <Text style={styles.extraLabel}>{item.label}</Text>
                    <Text style={styles.extraVal}>
                      {item.value || 'Not provided'}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                Call History ({lead.callLogs.length})
              </Text>
              {lead.callLogs.length === 0 ? (
                <Text style={styles.emptyLogs}>No calls recorded yet.</Text>
              ) : (
                lead.callLogs.map((log) => (
                  <View key={log.id} style={styles.logCard}>
                    <View style={styles.logTop}>
                      <Text style={styles.logAgent}>{log.agentName}</Text>
                      <Text style={styles.logMeta}>
                        {formatShortDateTime(log.calledAt)} · {log.duration}
                      </Text>
                    </View>
                    <Text style={styles.logType}>
                      {log.callType || 'MANUAL'} ·{' '}
                      {STATUS_META[log.statusAfter]?.label || log.statusAfter}
                    </Text>
                    <Text style={styles.logNote}>{log.note}</Text>
                  </View>
                ))
              )}
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.closeFooterBtn} onPress={onClose}>
              <Text style={styles.closeFooterText}>Close</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.callFooterBtn}
              onPress={() => {
                const target = lead;
                onClose();
                onCallAndLog(target);
              }}
            >
              <Text style={styles.callFooterText}>Call &amp; Auto-Track</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: BRAND.card,
    borderTopLeftRadius: RADIUS.card,
    borderTopRightRadius: RADIUS.card,
    borderTopWidth: 3,
    borderTopColor: BRAND.primary,
    maxHeight: '90%',
  },
  header: {
    backgroundColor: BRAND.surfaceSubtle,
    borderBottomWidth: 1,
    borderBottomColor: BRAND.border,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  code: {
    fontSize: 10,
    fontWeight: '700',
    color: BRAND.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    fontVariant: ['tabular-nums'],
  },
  name: {
    fontSize: 17,
    fontWeight: '700',
    color: BRAND.inkPrimary,
    marginTop: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    marginTop: 6,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: RADIUS.control,
    paddingHorizontal: 8,
    paddingVertical: 2,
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
  closeBtn: {
    padding: 6,
  },
  closeText: {
    color: BRAND.inkMuted,
    fontSize: 16,
  },
  body: {
    padding: 16,
  },
  infoCard: {
    backgroundColor: BRAND.surfaceSubtle,
    borderWidth: 1,
    borderColor: BRAND.border,
    borderRadius: RADIUS.control,
    padding: 12,
    marginBottom: 12,
  },
  infoLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: BRAND.inkMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  infoValue: {
    fontSize: 15,
    fontWeight: '700',
    color: BRAND.inkPrimary,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  infoEmail: {
    fontSize: 13,
    fontWeight: '600',
    color: BRAND.primary,
    marginTop: 2,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  gridBox: {
    width: '48.5%',
    backgroundColor: BRAND.card,
    borderWidth: 1,
    borderColor: BRAND.border,
    borderRadius: RADIUS.control,
    padding: 10,
  },
  gridVal: {
    fontSize: 13,
    fontWeight: '600',
    color: BRAND.inkPrimary,
    marginTop: 3,
  },
  section: {
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: BRAND.border,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: BRAND.inkMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  extraRow: {
    backgroundColor: BRAND.surfaceSubtle,
    borderWidth: 1,
    borderColor: BRAND.divider,
    borderRadius: RADIUS.control,
    padding: 10,
    marginBottom: 6,
  },
  extraLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: BRAND.inkMuted,
    textTransform: 'uppercase',
  },
  extraVal: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.inkPrimary,
    marginTop: 2,
  },
  emptyLogs: {
    fontSize: 12,
    color: BRAND.inkPlaceholder,
    fontStyle: 'italic',
    paddingVertical: 10,
  },
  logCard: {
    backgroundColor: BRAND.surfaceSubtle,
    borderWidth: 1,
    borderColor: BRAND.border,
    borderRadius: RADIUS.control,
    padding: 10,
    marginBottom: 8,
  },
  logTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  logAgent: {
    fontSize: 11,
    fontWeight: '600',
    color: BRAND.inkPrimary,
  },
  logMeta: {
    fontSize: 10,
    color: BRAND.inkMuted,
    fontVariant: ['tabular-nums'],
  },
  logType: {
    fontSize: 10,
    fontWeight: '700',
    color: BRAND.primary,
    marginTop: 3,
  },
  logNote: {
    fontSize: 12,
    color: BRAND.inkSecondary,
    marginTop: 4,
  },
  footer: {
    flexDirection: 'row',
    gap: 8,
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: BRAND.border,
    backgroundColor: BRAND.surfaceSubtle,
  },
  closeFooterBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: RADIUS.control,
    backgroundColor: BRAND.card,
    borderWidth: 1,
    borderColor: BRAND.borderStrong,
  },
  closeFooterText: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.inkSecondary,
  },
  callFooterBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: RADIUS.control,
    backgroundColor: BRAND.secondary,
    alignItems: 'center',
  },
  callFooterText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#ffffff',
  },
});
