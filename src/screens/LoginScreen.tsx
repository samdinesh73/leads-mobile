import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { getApiBaseUrl, login, setApiBaseUrl } from '../services/api';
import type { User } from '../types/crm';
import { BRAND, RADIUS } from '../theme/colors';

interface LoginScreenProps {
  onSuccess: (token: string, user: User) => void;
}

export function LoginScreen({ onSuccess }: LoginScreenProps) {
  const [email, setEmail] = useState('priya@leadscrm.com');
  const [password, setPassword] = useState('Leads@1234');
  const [apiUrl, setApiUrl] = useState('');
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getApiBaseUrl()
      .then(setApiUrl)
      .catch(() => { });
  }, []);

  async function handleLogin() {
    setError('');
    setLoading(true);
    try {
      if (apiUrl.trim()) {
        await setApiBaseUrl(apiUrl);
      }
      const res = await login(email.trim(), password);
      onSuccess(res.token, res.user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not sign in. Check server URL & credentials.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.card}>
          <View style={styles.brandHeader}>
            <Image
              source={require('../../assets/lead-logo.png')}
              style={styles.logoImg}
              resizeMode="contain"
            />
            <Text style={styles.title}>Mobile Call &amp; Recording Sync</Text>
            <Text style={styles.subtitle}>
              Sign in with your Leads CRM account
            </Text>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Text style={styles.label}>Email Address</Text>
          <TextInput
            style={styles.input}
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
            placeholder="priya@leadscrm.com"
            placeholderTextColor={BRAND.inkPlaceholder}
          />

          <Text style={styles.label}>Password</Text>
          <TextInput
            style={styles.input}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            placeholder="Enter password"
            placeholderTextColor={BRAND.inkPlaceholder}
          />

          <TouchableOpacity
            style={styles.serverToggle}
            onPress={() => setShowServerConfig((v) => !v)}
          >
            <Text style={styles.serverToggleText}>
              {showServerConfig ? 'Hide' : 'Configure'} Backend Server URL
            </Text>
          </TouchableOpacity>

          {showServerConfig && (
            <View style={styles.serverBox}>
              <Text style={styles.serverHint}>
                Android Emulator: http://10.0.2.2:5000/api{'\n'}
                Production / LAN: https://your-domain/api
              </Text>
              <TextInput
                style={[styles.input, { marginBottom: 0 }]}
                autoCapitalize="none"
                autoCorrect={false}
                value={apiUrl}
                onChangeText={setApiUrl}
                placeholder="https://your-domain/api"
                placeholderTextColor={BRAND.inkPlaceholder}
              />
            </View>
          )}

          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.buttonText}>Sign In &amp; Connect</Text>
            )}
          </TouchableOpacity>

          <View style={styles.quickSection}>
            <Text style={styles.quickHeading}>DEMO ACCOUNTS</Text>
            <View style={styles.quickRow}>
              <TouchableOpacity
                style={styles.quickChip}
                onPress={() => {
                  setEmail('priya@leadscrm.com');
                  setPassword('Leads@1234');
                }}
              >
                <Text style={styles.quickChipText}>Priya (Telecaller)</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.quickChip}
                onPress={() => {
                  setEmail('karthik@leadscrm.com');
                  setPassword('Leads@1234');
                }}
              >
                <Text style={styles.quickChipText}>Karthik (Telecaller)</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.quickChip}
                onPress={() => {
                  setEmail('admin@leadscrm.com');
                  setPassword('Leads@1234');
                }}
              >
                <Text style={styles.quickChipText}>Admin</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BRAND.canvas,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    backgroundColor: BRAND.card,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: BRAND.borderStrong,
    borderTopWidth: 3,
    borderTopColor: BRAND.primary,
    padding: 22,
  },
  brandHeader: {
    alignItems: 'flex-start',
    paddingBottom: 16,
    marginBottom: 18,
    borderBottomWidth: 1,
    borderBottomColor: BRAND.divider,
  },
  logoImg: {
    width: 128,
    height: 56,
    marginBottom: 10,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: BRAND.inkPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: BRAND.inkMuted,
    marginTop: 2,
  },
  errorBox: {
    backgroundColor: BRAND.dangerBg,
    borderColor: BRAND.dangerBorder,
    borderWidth: 1,
    borderRadius: RADIUS.control,
    padding: 10,
    marginBottom: 14,
  },
  errorText: {
    color: BRAND.dangerText,
    fontSize: 12,
    fontWeight: '600',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.inkSecondary,
    marginBottom: 5,
  },
  input: {
    backgroundColor: BRAND.card,
    borderWidth: 1,
    borderColor: BRAND.borderStrong,
    borderRadius: RADIUS.control,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: BRAND.inkPrimary,
    marginBottom: 13,
  },
  serverToggle: {
    marginBottom: 10,
  },
  serverToggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.primary,
  },
  serverBox: {
    backgroundColor: BRAND.surfaceSubtle,
    borderRadius: RADIUS.control,
    padding: 10,
    borderWidth: 1,
    borderColor: BRAND.border,
    marginBottom: 13,
  },
  serverHint: {
    fontSize: 11,
    color: BRAND.inkMuted,
    marginBottom: 8,
    lineHeight: 16,
  },
  button: {
    backgroundColor: BRAND.primary,
    borderRadius: RADIUS.control,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  buttonText: {
    color: '#ffffff',
    fontWeight: '600',
    fontSize: 13,
  },
  quickSection: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: BRAND.divider,
  },
  quickHeading: {
    fontSize: 10,
    fontWeight: '700',
    color: BRAND.inkMuted,
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickChip: {
    backgroundColor: BRAND.canvas,
    borderWidth: 1,
    borderColor: BRAND.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.control,
  },
  quickChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: BRAND.inkSecondary,
  },
});
