import { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';

import { useAuth } from '@/services/AuthContext';
import { assignmentService, CaseOffer } from '@/services/assignmentService';

type DriverAction = 'accept' | 'decline' | 'pickup' | 'arrive';

export default function DriverAssignments() {
  const router = useRouter();
  const { token } = useAuth();

  const [cases, setCases] = useState<CaseOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [actionCaseId, setActionCaseId] = useState<number | null>(null);

  const loadCases = useCallback(async () => {
    if (!token) {
      setError('Your session has expired. Please log in again.');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      const data = await assignmentService.getMyOffers(token);
      setCases(Array.isArray(data) ? data : []);
      setError('');
    } catch (err: any) {
      setError(err?.message || 'Unable to load assignments.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  // Reload every time the screen comes back into focus.
  useFocusEffect(
    useCallback(() => {
      loadCases();
    }, [loadCases]),
  );

  const handleRefresh = () => {
    setRefreshing(true);
    loadCases();
  };

  const performAction = async (item: CaseOffer, action: DriverAction) => {
    if (!token) {
      Alert.alert('Session expired', 'Please log in again.');
      return;
    }

    setActionCaseId(item.id);
    try {
      if (action === 'accept') await assignmentService.acceptCase(item.id, token);
      if (action === 'decline') await assignmentService.declineCase(item.id, token);
      if (action === 'pickup') await assignmentService.markPickup(item.id, token);
      if (action === 'arrive') await assignmentService.markArrived(item.id, token);
      await loadCases();
    } catch (err) {
      Alert.alert(
        'Assignment update failed',
        err instanceof Error ? err.message : 'Unable to update this assignment.',
      );
      await loadCases();
    } finally {
      setActionCaseId(null);
    }
  };

  const confirmAction = (item: CaseOffer, action: DriverAction) => {
    const prompts: Record<DriverAction, [string, string, string]> = {
      accept: ['Accept assignment?', 'Confirm you are ready to respond.', 'Accept'],
      decline: ['Decline assignment?', 'This returns the request to hospital staff.', 'Decline'],
      pickup: ['Confirm patient pickup?', 'Only confirm once the patient is on board.', 'Confirm Pickup'],
      arrive: ['Confirm hospital arrival?', 'Only confirm once you have reached the hospital.', 'Confirm Arrival'],
    };
    const [title, message, button] = prompts[action];

    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: button,
        style: action === 'decline' ? 'destructive' : 'default',
        onPress: () => void performAction(item, action),
      },
    ]);
  };

  const renderCase = ({ item }: { item: CaseOffer }) => {
    const status = String(item.status ?? 'unknown').toLowerCase();
    const busy = actionCaseId === item.id;

    return (
      <View style={styles.card}>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() =>
            router.push({
              pathname: '/driver-navigation',
              params: { caseId: String(item.id) },
            })
          }
        >
          <View style={styles.row}>
            <Text style={styles.caseId}>CASE #{item.id} ›</Text>
            <Text style={styles.status}>
              {status.replace(/_/g, ' ').toUpperCase()}
            </Text>
          </View>
          <Text style={styles.desc}>
            {item.emergency_desc || 'Medical Emergency'}
          </Text>
          <Text style={styles.severity}>
            Severity: {item.severity || 'Not specified'}
          </Text>
        </TouchableOpacity>

        <View style={styles.actions}>
          {status === 'assigned' && (
            <>
              <TouchableOpacity
                style={styles.actionButton}
                disabled={actionCaseId !== null}
                onPress={() => confirmAction(item, 'accept')}
              >
                <Text style={styles.actionText}>
                  {busy ? 'Updating…' : 'Accept Assignment'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.secondaryButton}
                disabled={actionCaseId !== null}
                onPress={() => confirmAction(item, 'decline')}
              >
                <Text style={styles.secondaryText}>Decline</Text>
              </TouchableOpacity>
            </>
          )}
          {status === 'dispatched' && (
            <TouchableOpacity
              style={styles.actionButton}
              disabled={actionCaseId !== null}
              onPress={() => confirmAction(item, 'pickup')}
            >
              <Text style={styles.actionText}>
                {busy ? 'Updating…' : 'Confirm Patient Pickup'}
              </Text>
            </TouchableOpacity>
          )}
          {status === 'picked_up' && (
            <TouchableOpacity
              style={styles.actionButton}
              disabled={actionCaseId !== null}
              onPress={() => confirmAction(item, 'arrive')}
            >
              <Text style={styles.actionText}>
                {busy ? 'Updating…' : 'Confirm Hospital Arrival'}
              </Text>
            </TouchableOpacity>
          )}
          {(status === 'dispatched' || status === 'picked_up') && (
            <TouchableOpacity
              style={styles.navigationButton}
              onPress={() =>
                router.push({
                  pathname: '/driver-navigation',
                  params: { caseId: String(item.id) },
                })
              }
            >
              <Text style={styles.navigationText}>
                {status === 'picked_up' ? 'Navigate to Hospital' : 'Navigate to Patient'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const renderBody = () => {
    if (loading) {
      return <ActivityIndicator size="large" color="#E63946" style={{ marginTop: 50 }} />;
    }

    if (error && cases.length === 0) {
      return (
        <View style={styles.errorWrap}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => {
              setLoading(true);
              loadCases();
            }}
          >
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <FlatList
        data={cases}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderCase}
        contentContainerStyle={{ padding: 20, flexGrow: 1 }}
        ListEmptyComponent={<Text style={styles.emptyText}>No assignments found.</Text>}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#FFFFFF" />
        }
      />
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>My Assignments</Text>
      </View>

      {renderBody()}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#081321' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#263C54',
  },
  backText: { color: '#9FB0C3', fontSize: 16, marginRight: 15 },
  title: { color: '#FFF', fontSize: 20, fontWeight: 'bold' },
  emptyText: { color: '#9FB0C3', textAlign: 'center', marginTop: 50 },
  errorWrap: { padding: 24, alignItems: 'center', marginTop: 40 },
  errorText: { color: '#F5B942', textAlign: 'center', fontSize: 14, lineHeight: 21 },
  retryButton: {
    marginTop: 18,
    backgroundColor: '#E63946',
    borderRadius: 11,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  retryText: { color: '#FFF', fontWeight: 'bold', fontSize: 13 },
  card: {
    backgroundColor: '#122238',
    padding: 15,
    borderRadius: 12,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: '#263C54',
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  caseId: { color: '#FFF', fontWeight: 'bold' },
  status: { color: '#F2C879', fontSize: 12, fontWeight: 'bold' },
  desc: { color: '#D1D9E6', fontSize: 14, marginBottom: 10 },
  severity: { color: '#E63946', fontSize: 12, fontWeight: 'bold' },
  actions: { marginTop: 14, gap: 9 },
  actionButton: {
    backgroundColor: '#E63946',
    borderRadius: 10,
    padding: 13,
    alignItems: 'center',
  },
  actionText: { color: '#FFF', fontWeight: 'bold' },
  secondaryButton: {
    borderWidth: 1,
    borderColor: '#E63946',
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
  },
  secondaryText: { color: '#E63946', fontWeight: 'bold' },
  navigationButton: {
    borderWidth: 1,
    borderColor: '#263C54',
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
  },
  navigationText: { color: '#FFF', fontWeight: 'bold' },
});