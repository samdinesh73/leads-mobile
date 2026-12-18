import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  SafeAreaView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  fetchLeads,
  fetchMe,
  getStoredToken,
  logout,
  setStoredToken,
} from './src/services/api';
import type { Lead, LeadsKpis, User } from './src/types/crm';
import { BRAND, RADIUS } from './src/theme/colors';
import { LoginScreen } from './src/screens/LoginScreen';
import { LeadsScreen } from './src/screens/LeadsScreen';
import { CallSyncScreen } from './src/screens/CallSyncScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';

interface ErrorBoundaryState {
  errorMessage: string | null;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { errorMessage: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { errorMessage: error?.message || 'Unexpected application error' };
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <SafeAreaView style={styles.errorContainer}>
          <StatusBar style="dark" />
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Leads Call Tracker Error</Text>
            <Text style={styles.errorBody}>{this.state.errorMessage}</Text>
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={() => this.setState({ errorMessage: null })}
            >
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      );
    }
    return this.props.children;
  }
}

function MainApp() {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [leads, setLeads] = useState<Lead[]>([]);
  const [kpis, setKpis] = useState<LeadsKpis>({ dueToday: 0 });
  const [activeTab, setActiveTab] = useState<'LEADS' | 'CALL_SYNC' | 'SETTINGS'>('LEADS');

  const loadData = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetchLeads();
      setLeads(res.leads);
      setKpis(res.kpis);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    async function init() {
      try {
        const token = await getStoredToken();
        if (!token) {
          return;
        }
        const me = await fetchMe();
        setUser(me.user);
        await loadData();
      } catch {
        await setStoredToken(null).catch(() => { });
        setUser(null);
      } finally {
        setBooting(false);
      }
    }
    init();
  }, [loadData]);

  async function handleLoginSuccess(token: string, loggedUser: User) {
    await setStoredToken(token);
    setUser(loggedUser);
    try {
      await loadData();
    } catch {
      // Allow workspace to render even if initial refresh fails
    }
  }

  async function handleLogout() {
    await logout().catch(() => {});
    await setStoredToken(null);
    setUser(null);
    setLeads([]);
  }

  if (booting) {
    return (
      <SafeAreaView style={styles.bootContainer}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" color={BRAND.primary} />
        <Text style={styles.bootText}>Loading Leads Call Tracker...</Text>
      </SafeAreaView>
    );
  }

  if (!user) {
    return (
      <>
        <StatusBar style="dark" />
        <LoginScreen onSuccess={handleLoginSuccess} />
      </>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <Image
          source={require('./assets/lead-logo.png')}
          style={styles.headerLogo}
          resizeMode="contain"
        />
        <View style={styles.headerDivider} />
        <View style={{ flex: 1 }}>
          <Text style={styles.agentName} numberOfLines={1}>
            {user.name}
          </Text>
          <Text style={styles.agentRole}>
            {user.role === 'ADMIN' ? 'Admin Control' : 'Telecaller'}
          </Text>
        </View>
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      <View style={{ flex: 1 }}>
        {activeTab === 'LEADS' ? (
          <LeadsScreen
            leads={leads}
            kpis={kpis}
            refreshing={refreshing}
            onRefresh={loadData}
          />
        ) : activeTab === 'CALL_SYNC' ? (
          <CallSyncScreen leads={leads} onRefreshLeads={loadData} />
        ) : (
          <SettingsScreen />
        )}
      </View>

      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={[
            styles.bottomTab,
            activeTab === 'LEADS' && styles.bottomTabActive,
          ]}
          onPress={() => setActiveTab('LEADS')}
        >
          <Text
            style={[
              styles.bottomTabText,
              activeTab === 'LEADS' && styles.bottomTabTextActive,
            ]}
          >
            Leads ({leads.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.bottomTab,
            activeTab === 'CALL_SYNC' && styles.bottomTabActive,
          ]}
          onPress={() => setActiveTab('CALL_SYNC')}
        >
          <Text
            style={[
              styles.bottomTabText,
              activeTab === 'CALL_SYNC' && styles.bottomTabTextActive,
            ]}
          >
            Call Sync
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.bottomTab,
            activeTab === 'SETTINGS' && styles.bottomTabActive,
          ]}
          onPress={() => setActiveTab('SETTINGS')}
        >
          <Text
            style={[
              styles.bottomTabText,
              activeTab === 'SETTINGS' && styles.bottomTabTextActive,
            ]}
          >
            Settings
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <MainApp />
    </AppErrorBoundary>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: BRAND.canvas,
  },
  errorCard: {
    backgroundColor: BRAND.card,
    borderRadius: RADIUS.card,
    padding: 20,
    borderWidth: 1,
    borderColor: BRAND.dangerBorder,
    borderTopWidth: 3,
    borderTopColor: BRAND.dangerText,
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: BRAND.dangerText,
    marginBottom: 8,
  },
  errorBody: {
    fontSize: 13,
    color: BRAND.inkSecondary,
    marginBottom: 14,
  },
  retryBtn: {
    backgroundColor: BRAND.primary,
    borderRadius: RADIUS.control,
    paddingVertical: 10,
    alignItems: 'center',
  },
  retryText: {
    color: '#ffffff',
    fontWeight: '600',
    fontSize: 13,
  },
  bootContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND.canvas,
  },
  bootText: {
    marginTop: 10,
    fontSize: 13,
    color: BRAND.inkMuted,
  },
  container: {
    flex: 1,
    backgroundColor: BRAND.canvas,
    paddingTop: Platform.OS === 'android' ? RNStatusBar.currentHeight || 28 : 0,
  },
  header: {
    backgroundColor: BRAND.card,
    borderBottomWidth: 1,
    borderBottomColor: BRAND.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerLogo: {
    width: 68,
    height: 30,
  },
  headerDivider: {
    width: 1,
    height: 22,
    backgroundColor: BRAND.border,
  },
  agentName: {
    fontSize: 13,
    fontWeight: '600',
    color: BRAND.inkPrimary,
  },
  agentRole: {
    fontSize: 11,
    fontWeight: '600',
    color: BRAND.secondary,
    marginTop: 1,
  },
  logoutBtn: {
    backgroundColor: BRAND.card,
    borderWidth: 1,
    borderColor: BRAND.borderStrong,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.control,
  },
  logoutText: {
    fontSize: 11,
    fontWeight: '600',
    color: BRAND.inkSecondary,
  },
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: BRAND.card,
    borderTopWidth: 1,
    borderTopColor: BRAND.border,
  },
  bottomTab: {
    flex: 1,
    paddingVertical: 13,
    alignItems: 'center',
    borderTopWidth: 2,
    borderTopColor: 'transparent',
    backgroundColor: BRAND.card,
  },
  bottomTabActive: {
    borderTopColor: BRAND.primary,
    backgroundColor: BRAND.surfaceSubtle,
  },
  bottomTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.inkMuted,
  },
  bottomTabTextActive: {
    color: BRAND.primary,
    fontWeight: '700',
  },
});
