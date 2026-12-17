import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  type DeviceCallRecord,
  pickAudioFile,
  type RecordingFileCandidate,
} from '../../modules/leads-call-log';
import { logLeadCall, uploadCallRecording } from '../services/api';
import type { Lead, LeadStatus } from '../types/crm';
import { BRAND, RADIUS } from '../theme/colors';

interface DispositionModalProps {
  visible: boolean;
  lead: Lead | null;
  detectedCall: DeviceCallRecord | null;
  initialRecording?: RecordingFileCandidate | null;
  autoUploadedRecordingName?: string | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const STATUS_OPTIONS: { value: LeadStatus; label: string }[] = [
  { value: 'FOLLOW_UP', label: 'Follow-up' },
  { value: 'INTERESTED', label: 'Interested' },
  { value: 'SITE_VISIT', label: 'Meeting / Demo' },
  { value: 'CLOSED', label: 'Closed' },
  { value: 'NOT_INTERESTED', label: 'Not Interested' },
];

const QUICK_NOTES = [
  'Client requested brochure & pricing details on WhatsApp.',
  'Confirmed meeting / demo for this week.',
  'Call not answered / busy. Will retry later.',
  'Discussed requirements and pricing plan.',
];

function buildFollowUpIso(
  preset: 'TODAY_5PM' | 'TOMORROW_11AM' | 'IN_3_DAYS' | 'NONE'
): string | null {
  if (preset === 'NONE') return null;
  const d = new Date();
  if (preset === 'TODAY_5PM') {
    d.setHours(17, 0, 0, 0);
  } else if (preset === 'TOMORROW_11AM') {
    d.setDate(d.getDate() + 1);
    d.setHours(11, 0, 0, 0);
  } else if (preset === 'IN_3_DAYS') {
    d.setDate(d.getDate() + 3);
    d.setHours(11, 0, 0, 0);
  }
  return d.toISOString();
}

export function DispositionModal({
  visible,
  lead,
  detectedCall,
  initialRecording = null,
  autoUploadedRecordingName = null,
  onClose,
  onSaved,
}: DispositionModalProps) {
  const [status, setStatus] = useState<LeadStatus>('FOLLOW_UP');
  const [followUpPreset, setFollowUpPreset] = useState<
    'TODAY_5PM' | 'TOMORROW_11AM' | 'IN_3_DAYS' | 'NONE'
  >('TOMORROW_11AM');
  const [duration, setDuration] = useState('01:00');
  const [note, setNote] = useState('');
  const [attachedAudio, setAttachedAudio] =
    useState<RecordingFileCandidate | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!lead) return;
    setStatus(lead.status === 'NEW' ? 'FOLLOW_UP' : lead.status);
    setFollowUpPreset(
      lead.status === 'CLOSED' || lead.status === 'NOT_INTERESTED'
        ? 'NONE'
        : 'TOMORROW_11AM'
    );
    setAttachedAudio(initialRecording || null);
    if (detectedCall) {
      setDuration(detectedCall.durationFormatted || '00:00');
      if (detectedCall.callType === 'MISSED') {
        setNote('Missed / unanswered call.');
      } else {
        setNote('');
      }
    } else {
      setDuration('01:00');
      setNote('');
    }
  }, [lead, detectedCall, initialRecording, visible]);

  if (!lead) return null;

  async function handleSave() {
    if (!lead) return;
    if (!note.trim()) {
      Alert.alert('Note required', 'Please enter or tap a quick call note.');
      return;
    }

    setSaving(true);
    try {
      const nextFollowUp =
        status === 'CLOSED' || status === 'NOT_INTERESTED'
          ? null
          : buildFollowUpIso(followUpPreset);

      const res = await logLeadCall(lead.id, {
        status,
        nextFollowUp,
        note: note.trim(),
        duration: duration.trim() || '00:00',
        callType: detectedCall ? detectedCall.callType : 'OUTGOING',
        phoneNumber: detectedCall?.phoneNumber || lead.phone,
        deviceCallId: detectedCall?.deviceCallId,
        calledAt: detectedCall?.calledAtIso,
      });

      if (attachedAudio && res.callLogId) {
        await uploadCallRecording(res.callLogId, attachedAudio);
      }

      await onSaved();
      onClose();
    } catch (err) {
      Alert.alert(
        'Sync Failed',
        err instanceof Error ? err.message : 'Unable to save call log.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>
                {detectedCall
                  ? `Auto-Detected ${detectedCall.callType} Call`
                  : 'Log Telecaller Call'}
              </Text>
              <Text style={styles.title}>{lead.name}</Text>
              <Text style={styles.sub}>{lead.phone}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
            {detectedCall && (
              <View style={styles.detectedBanner}>
                <Text style={styles.detectedTitle}>
                  Captured &amp; Synced from Android Call Log
                </Text>
                <Text style={styles.detectedSub}>
                  Type: {detectedCall.callType} · Duration:{' '}
                  {detectedCall.durationFormatted} ({detectedCall.durationSeconds}s)
                </Text>
              </View>
            )}

            <Text style={styles.label}>Lead Stage / Status</Text>
            <View style={styles.chipGrid}>
              {STATUS_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt.value}
                  onPress={() => setStatus(opt.value)}
                  style={[
                    styles.choiceChip,
                    status === opt.value && styles.choiceChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      status === opt.value && styles.choiceChipTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {status !== 'CLOSED' && status !== 'NOT_INTERESTED' && (
              <>
                <Text style={styles.label}>Next Follow-up Schedule</Text>
                <View style={styles.chipGrid}>
                  {[
                    { key: 'TODAY_5PM' as const, label: 'Today 5 PM' },
                    { key: 'TOMORROW_11AM' as const, label: 'Tomorrow 11 AM' },
                    { key: 'IN_3_DAYS' as const, label: 'In 3 Days' },
                    { key: 'NONE' as const, label: 'None' },
                  ].map((p) => (
                    <TouchableOpacity
                      key={p.key}
                      onPress={() => setFollowUpPreset(p.key)}
                      style={[
                        styles.choiceChip,
                        followUpPreset === p.key && styles.choiceChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceChipText,
                          followUpPreset === p.key &&
                            styles.choiceChipTextActive,
                        ]}
                      >
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            <Text style={styles.label}>Call Duration (MM:SS)</Text>
            <TextInput
              style={styles.input}
              value={duration}
              onChangeText={setDuration}
              placeholder="01:30"
              placeholderTextColor={BRAND.inkPlaceholder}
            />

            <Text style={styles.label}>Call Recording Audio</Text>
            {autoUploadedRecordingName ? (
              <View style={styles.recordingAttachedBox}>
                <Text style={styles.recordingAttachedTitle}>
                  Auto-Uploaded to Server: {autoUploadedRecordingName}
                </Text>
              </View>
            ) : attachedAudio ? (
              <View style={styles.recordingAttachedBox}>
                <Text style={styles.recordingAttachedTitle}>
                  Ready to Upload: {attachedAudio.name} (
                  {Math.max(1, Math.round(attachedAudio.size / 1024))} KB)
                </Text>
                <TouchableOpacity onPress={() => setAttachedAudio(null)}>
                  <Text style={styles.removeAudioText}>Remove</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.attachAudioBtn}
                onPress={async () => {
                  try {
                    const picked = await pickAudioFile();
                    if (picked) setAttachedAudio(picked);
                  } catch (err) {
                    Alert.alert(
                      'Audio Picker Error',
                      err instanceof Error
                        ? err.message
                        : 'Could not pick audio file.'
                    );
                  }
                }}
              >
                <Text style={styles.attachAudioText}>
                  + Attach Recording File (.m4a / .mp3)
                </Text>
              </TouchableOpacity>
            )}

            <Text style={styles.label}>Quick Notes</Text>
            <View style={styles.quickNotesWrap}>
              {QUICK_NOTES.map((snippet) => (
                <TouchableOpacity
                  key={snippet}
                  style={styles.quickNoteChip}
                  onPress={() =>
                    setNote((prev) =>
                      prev.trim() ? `${prev.trim()} ${snippet}` : snippet
                    )
                  }
                >
                  <Text style={styles.quickNoteText}>+ {snippet}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Call Discussion Notes *</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              multiline
              numberOfLines={3}
              value={note}
              onChangeText={setNote}
              placeholder="Summarize client requirements, budget & meeting feedback..."
              placeholderTextColor={BRAND.inkPlaceholder}
            />
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.saveBtn, saving && { opacity: 0.6 }]}
              onPress={handleSave}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <Text style={styles.saveText}>Sync Call Log to CRM</Text>
              )}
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
    alignItems: 'center',
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    color: BRAND.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: BRAND.inkPrimary,
    marginTop: 2,
  },
  sub: {
    fontSize: 12,
    color: BRAND.inkMuted,
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  closeBtn: {
    padding: 6,
    borderRadius: RADIUS.control,
  },
  closeText: {
    color: BRAND.inkMuted,
    fontSize: 16,
  },
  body: {
    padding: 16,
  },
  detectedBanner: {
    backgroundColor: BRAND.secondaryBg,
    borderWidth: 1,
    borderColor: BRAND.secondaryBorder,
    borderRadius: RADIUS.control,
    padding: 11,
    marginBottom: 14,
  },
  detectedTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: BRAND.secondary,
  },
  detectedSub: {
    fontSize: 12,
    color: BRAND.inkSecondary,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.inkSecondary,
    marginBottom: 7,
    marginTop: 4,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 12,
  },
  choiceChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADIUS.control,
    backgroundColor: BRAND.canvas,
    borderWidth: 1,
    borderColor: BRAND.border,
  },
  choiceChipActive: {
    backgroundColor: BRAND.primary,
    borderColor: BRAND.primary,
  },
  choiceChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.inkSecondary,
  },
  choiceChipTextActive: {
    color: '#ffffff',
  },
  input: {
    backgroundColor: BRAND.card,
    borderWidth: 1,
    borderColor: BRAND.borderStrong,
    borderRadius: RADIUS.control,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13,
    color: BRAND.inkPrimary,
    marginBottom: 12,
  },
  textArea: {
    minHeight: 82,
    textAlignVertical: 'top',
  },
  quickNotesWrap: {
    gap: 6,
    marginBottom: 12,
  },
  quickNoteChip: {
    backgroundColor: BRAND.surfaceSubtle,
    borderWidth: 1,
    borderColor: BRAND.border,
    borderRadius: RADIUS.control,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  quickNoteText: {
    fontSize: 11,
    color: BRAND.inkSubtle,
  },
  attachAudioBtn: {
    backgroundColor: BRAND.surfaceSubtle,
    borderWidth: 1,
    borderColor: BRAND.borderStrong,
    borderRadius: RADIUS.control,
    paddingVertical: 10,
    alignItems: 'center',
    marginBottom: 12,
  },
  attachAudioText: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.primary,
  },
  recordingAttachedBox: {
    backgroundColor: BRAND.secondaryBg,
    borderWidth: 1,
    borderColor: BRAND.secondaryBorder,
    borderRadius: RADIUS.control,
    padding: 10,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  recordingAttachedTitle: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: BRAND.secondary,
  },
  removeAudioText: {
    fontSize: 11,
    fontWeight: '600',
    color: BRAND.dangerText,
  },
  footer: {
    flexDirection: 'row',
    gap: 8,
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: BRAND.border,
    backgroundColor: BRAND.surfaceSubtle,
  },
  cancelBtn: {
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: RADIUS.control,
    backgroundColor: BRAND.card,
    borderWidth: 1,
    borderColor: BRAND.borderStrong,
  },
  cancelText: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.inkSecondary,
  },
  saveBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: RADIUS.control,
    backgroundColor: BRAND.primary,
    alignItems: 'center',
  },
  saveText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#ffffff',
  },
});
