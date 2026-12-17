import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  listRecordingsInLocation,
  pickRecordingFolder,
  type RecordingFileCandidate,
  requestAudioPermission,
} from '../../modules/leads-call-log';
import {
  getApiBaseUrl,
  getRecordingStorageConfig,
  setApiBaseUrl,
  setRecordingStorageConfig,
} from '../services/api';
import { BRAND, RADIUS } from '../theme/colors';

const PRESET_FOLDERS = [
  {
    label: 'Recordings > Record > Call',
    value: 'Recordings/Record/Call',
  },
  {
    label: 'Recordings > Call',
    value: 'Recordings/Call',
  },
  {
    label: 'MIUI > sound_recorder > call_rec',
    value: 'MIUI/sound_recorder/call_rec',
  },
  {
    label: 'Music > Recordings > Call Recordings',
    value: 'Music/Recordings/Call Recordings',
  },
];

export function SettingsScreen() {
  const [location, setLocation] = useState('Recordings/Record/Call');
  const [label, setLabel] = useState(
    'Phone storage > Recordings > Record > Call'
  );
  const [autoUpload, setAutoUpload] = useState(true);
  const [apiUrl, setApiUrl] = useState('');

  const [testing, setTesting] = useState(false);
  const [previewFiles, setPreviewFiles] = useState<RecordingFileCandidate[]>(
    []
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getRecordingStorageConfig().then((cfg) => {
      setLocation(cfg.location);
      setLabel(cfg.label);
      setAutoUpload(cfg.autoUpload);
    });
    getApiBaseUrl().then(setApiUrl);
  }, []);

  async function handleBrowseFolder() {
    await requestAudioPermission();
    try {
      const picked = await pickRecordingFolder();
      if (picked) {
        setLocation(picked.uri);
        setLabel(`Selected Folder: ${picked.name}`);
        await setRecordingStorageConfig({
          location: picked.uri,
          label: `Selected Folder: ${picked.name}`,
          autoUpload,
        });
        Alert.alert(
          'Folder Selected',
          `Configured "${picked.name}" for automatic call recording detection.`
        );
      }
    } catch (err) {
      Alert.alert(
        'Folder Picker Error',
        err instanceof Error ? err.message : 'Unable to open folder picker.'
      );
    }
  }

  async function handleTestScan() {
    await requestAudioPermission();
    setTesting(true);
    try {
      const files = await listRecordingsInLocation(location, 6);
      setPreviewFiles(files);
      if (files.length === 0) {
        Alert.alert(
          'No Recordings Found Here',
          'No audio files found in this folder yet. If your Android phone blocks path access, tap "Browse Folder on Phone" and pick Recordings > Record > Call directly.'
        );
      }
    } catch (err) {
      Alert.alert(
        'Scan Failed',
        err instanceof Error ? err.message : 'Unable to scan folder.'
      );
    } finally {
      setTesting(false);
    }
  }

  async function handleSaveAll() {
    setSaving(true);
    try {
      await setRecordingStorageConfig({
        location: location.trim() || 'Recordings/Record/Call',
        label: label.trim() || location.trim() || 'Recordings/Record/Call',
        autoUpload,
      });
      if (apiUrl.trim()) {
        await setApiBaseUrl(apiUrl);
      }
      Alert.alert('Settings Saved', 'Storage location & server settings updated.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: 28 }}
    >
      <View style={styles.card}>
        <Text style={styles.sectionEyebrow}>AUDIO SYNC DIRECTORY</Text>
        <Text style={styles.sectionTitle}>Call Recording Storage Location</Text>
        <Text style={styles.sectionSub}>
          Configure where your phone saves call recordings so Leads Call Tracker
          can auto-match and upload them to the Admin dashboard.
        </Text>

        <View style={styles.activeBox}>
          <Text style={styles.activeLabel}>Current Configured Folder</Text>
          <Text style={styles.activeValue}>{label}</Text>
          <Text style={styles.activePath} numberOfLines={2}>
            {location}
          </Text>
        </View>

        <TouchableOpacity style={styles.browseBtn} onPress={handleBrowseFolder}>
          <Text style={styles.browseBtnText}>
            Browse Folder on Phone (Recommended)
          </Text>
        </TouchableOpacity>

        <Text style={styles.fieldLabel}>Or Enter Folder Path Manually</Text>
        <TextInput
          style={styles.input}
          value={location}
          onChangeText={(txt) => {
            setLocation(txt);
            setLabel(txt);
          }}
          placeholder="Recordings/Record/Call"
          placeholderTextColor={BRAND.inkPlaceholder}
        />

        <Text style={styles.fieldLabel}>Common Phone Recording Presets</Text>
        <View style={styles.presetWrap}>
          {PRESET_FOLDERS.map((p) => (
            <TouchableOpacity
              key={p.value}
              style={[
                styles.presetChip,
                location === p.value && styles.presetChipActive,
              ]}
              onPress={() => {
                setLocation(p.value);
                setLabel(p.label);
              }}
            >
              <Text
                style={[
                  styles.presetText,
                  location === p.value && styles.presetTextActive,
                ]}
              >
                {p.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchTitle}>
              Auto-upload recording after call
            </Text>
            <Text style={styles.switchSub}>
              Automatically find matching .m4a/.mp3 audio and upload to CRM
            </Text>
          </View>
          <Switch
            value={autoUpload}
            onValueChange={setAutoUpload}
            trackColor={{ false: BRAND.borderStrong, true: BRAND.secondary }}
            thumbColor="#ffffff"
          />
        </View>

        <TouchableOpacity
          style={styles.testBtn}
          onPress={handleTestScan}
          disabled={testing}
        >
          {testing ? (
            <ActivityIndicator size="small" color={BRAND.primary} />
          ) : (
            <Text style={styles.testBtnText}>
              Test Scan Configured Folder
            </Text>
          )}
        </TouchableOpacity>

        {previewFiles.length > 0 && (
          <View style={styles.previewBox}>
            <Text style={styles.previewTitle}>
              Found {previewFiles.length} Recent Recording(s):
            </Text>
            {previewFiles.map((f, idx) => (
              <Text key={`${f.name}-${idx}`} style={styles.previewItem}>
                · {f.name} ({Math.max(1, Math.round(f.size / 1024))} KB)
              </Text>
            ))}
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionEyebrow}>API CONNECTION</Text>
        <Text style={styles.sectionTitle}>Backend Server URL</Text>
        <Text style={styles.fieldLabel}>API Base URL</Text>
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          value={apiUrl}
          onChangeText={setApiUrl}
          placeholder="https://your-domain/api"
          placeholderTextColor={BRAND.inkPlaceholder}
        />

        <TouchableOpacity
          style={styles.saveBtn}
          onPress={handleSaveAll}
          disabled={saving}
        >
          <Text style={styles.saveBtnText}>
            {saving ? 'Saving...' : 'Save Settings'}
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 12,
  },
  card: {
    backgroundColor: BRAND.card,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: BRAND.border,
    borderTopWidth: 3,
    borderTopColor: BRAND.primary,
    padding: 15,
    marginBottom: 12,
  },
  sectionEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    color: BRAND.secondary,
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: BRAND.inkPrimary,
  },
  sectionSub: {
    fontSize: 12,
    color: BRAND.inkMuted,
    marginTop: 4,
    lineHeight: 17,
  },
  activeBox: {
    marginTop: 12,
    backgroundColor: BRAND.surfaceSubtle,
    borderRadius: RADIUS.control,
    padding: 11,
    borderWidth: 1,
    borderColor: BRAND.border,
  },
  activeLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: BRAND.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  activeValue: {
    fontSize: 13,
    fontWeight: '600',
    color: BRAND.inkPrimary,
    marginTop: 2,
  },
  activePath: {
    fontSize: 11,
    color: BRAND.inkSubtle,
    marginTop: 2,
  },
  browseBtn: {
    marginTop: 12,
    backgroundColor: BRAND.primary,
    borderRadius: RADIUS.control,
    paddingVertical: 11,
    alignItems: 'center',
  },
  browseBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.inkSecondary,
    marginTop: 14,
    marginBottom: 6,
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
  },
  presetWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.control,
    backgroundColor: BRAND.canvas,
    borderWidth: 1,
    borderColor: BRAND.border,
  },
  presetChipActive: {
    backgroundColor: BRAND.primary,
    borderColor: BRAND.primary,
  },
  presetText: {
    fontSize: 11,
    fontWeight: '600',
    color: BRAND.inkSecondary,
  },
  presetTextActive: {
    color: '#ffffff',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: BRAND.divider,
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: BRAND.inkPrimary,
  },
  switchSub: {
    fontSize: 11,
    color: BRAND.inkMuted,
    marginTop: 2,
  },
  testBtn: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: BRAND.borderStrong,
    backgroundColor: BRAND.surfaceSubtle,
    borderRadius: RADIUS.control,
    paddingVertical: 10,
    alignItems: 'center',
  },
  testBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.primary,
  },
  previewBox: {
    marginTop: 10,
    backgroundColor: BRAND.secondaryBg,
    borderRadius: RADIUS.control,
    padding: 10,
    borderWidth: 1,
    borderColor: BRAND.secondaryBorder,
  },
  previewTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: BRAND.secondary,
    marginBottom: 4,
  },
  previewItem: {
    fontSize: 11,
    color: BRAND.inkSecondary,
    marginTop: 2,
  },
  saveBtn: {
    marginTop: 14,
    backgroundColor: BRAND.secondary,
    borderRadius: RADIUS.control,
    paddingVertical: 11,
    alignItems: 'center',
  },
  saveBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
});
