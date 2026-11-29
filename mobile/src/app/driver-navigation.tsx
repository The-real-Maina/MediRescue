import { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, Alert, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { useAuth } from '@/services/AuthContext';
import { assignmentService, CaseOffer } from '@/services/assignmentService';

export default function NavigationTracking() {
  const router = useRouter();
  const { caseId } = useLocalSearchParams<{ caseId?: string | string[] }>();
  const { token } = useAuth();
  const [activeCase, setActiveCase] = useState<CaseOffer | null>(null);
  const [loading, setLoading] = useState(true);
  const [locationMessage, setLocationMessage] = useState('');
  const requestedCaseId = Array.isArray(caseId) ? caseId[0] : caseId;

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      let locationSubscription: Location.LocationSubscription | null = null;
      let locationUpdatePending = false;

      const fetchCase = async () => {
        setLoading(true);
        if (!token) {
          setActiveCase(null);
          setLocationMessage('Your session has expired. Please log in again.');
          setLoading(false);
          return;
        }

        try {
          const data = await assignmentService.getMyOffers(token);
          if (cancelled) return;

          const activeStatuses = ['dispatched', 'picked_up'];
          const navigableStatuses = ['assigned', ...activeStatuses];
          const requested = requestedCaseId
            ? data.find(
                (item) =>
                  String(item.id) === requestedCaseId &&
                  navigableStatuses.includes(item.status),
              )
            : undefined;
          const active =
            requested ??
            data.find((item) => activeStatuses.includes(item.status)) ??
            data.find((item) => item.status === 'assigned') ??
            null;

          setActiveCase(active);

          if (!active || !activeStatuses.includes(active.status)) {
            setLocationMessage(
              active?.status === 'assigned'
                ? 'Accept this assignment before starting navigation or GPS tracking.'
                : 'No active assignment is available for live navigation.',
            );
            return;
          }

          const permission = await Location.requestForegroundPermissionsAsync();
          if (cancelled) return;
          if (permission.status !== 'granted') {
            setLocationMessage(
              'Allow location access to share your ambulance position with the patient.',
            );
            return;
          }

          setLocationMessage('Starting live GPS sharing…');
          const subscription = await Location.watchPositionAsync(
            {
              accuracy: Location.Accuracy.High,
              timeInterval: 10000,
              distanceInterval: 10,
            },
            ({ coords }) => {
              if (cancelled || locationUpdatePending) return;
              locationUpdatePending = true;
              void assignmentService
                .updateDriverLocation(token, coords.latitude, coords.longitude)
                .then(() => {
                  if (!cancelled) {
                    setLocationMessage('Live GPS sharing is active.');
                  }
                })
                .catch((error: unknown) => {
                  if (!cancelled) {
                    setLocationMessage(
                      error instanceof Error
                        ? `GPS update failed: ${error.message}`
                        : 'GPS update failed. Check your connection and try again.',
                    );
                  }
                })
                .finally(() => {
                  locationUpdatePending = false;
                });
            },
          );
          if (cancelled) {
            subscription.remove();
          } else {
            locationSubscription = subscription;
          }
        } catch (error) {
          if (!cancelled) {
            setLocationMessage(
              error instanceof Error
                ? error.message
                : 'Unable to load the active assignment.',
            );
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      };

      void fetchCase();

      return () => {
        cancelled = true;
        locationSubscription?.remove();
      };
    }, [token, requestedCaseId]),
  );

  const openMaps = () => {
    if (!activeCase) return;

    const headingToHospital = activeCase.status === 'picked_up';
    const rawLatitude = headingToHospital
      ? activeCase.hospital_lat
      : activeCase.pickup_lat;
    const rawLongitude = headingToHospital
      ? activeCase.hospital_lng
      : activeCase.pickup_lng;

    if (rawLatitude == null || rawLongitude == null) {
      Alert.alert(
        'Location unavailable',
        headingToHospital
          ? 'Hospital coordinates are not available for this assignment.'
          : 'Pickup coordinates are not available for this assignment.',
      );
      return;
    }

    const latitude = Number(rawLatitude);
    const longitude = Number(rawLongitude);
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      Alert.alert('Location unavailable', 'The destination coordinates are invalid.');
      return;
    }

    const url = `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving&dir_action=navigate`;
    void Linking.openURL(url).catch(() => {
      Alert.alert('Navigation unavailable', 'Unable to open a maps app on this device.');
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Navigation</Text>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#E63946" style={{ marginTop: 50 }} />
      ) : !activeCase ? (
        <View style={styles.center}>
          <Text style={styles.emptyText}>No active navigation route.</Text>
        </View>
      ) : (
        <View style={styles.content}>
          <View style={styles.mapPlaceholder}>
            <Text style={styles.mapIcon}>📍</Text>
            <Text style={styles.mapText}>
              {activeCase.status === 'picked_up'
                ? activeCase.hospital_name || 'Hospital'
                : 'Patient Pickup'}
            </Text>
            <Text style={styles.coords}>
              {activeCase.status === 'picked_up'
                ? `${activeCase.hospital_lat ?? 'N/A'}, ${activeCase.hospital_lng ?? 'N/A'}`
                : `${activeCase.pickup_lat ?? 'N/A'}, ${activeCase.pickup_lng ?? 'N/A'}`}
            </Text>
          </View>

          <Text style={styles.locationMessage}>{locationMessage}</Text>
          <TouchableOpacity style={styles.navButton} onPress={openMaps}>
            <Text style={styles.navButtonText}>
              {activeCase.status === 'picked_up'
                ? 'Navigate to Hospital'
                : 'Navigate to Patient'}
            </Text>
          </TouchableOpacity>
          <Text style={styles.note}>
            Keep this screen open to share live GPS location.
          </Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#081321' },
  header: { flexDirection: 'row', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#263C54' },
  backText: { color: '#9FB0C3', fontSize: 16, marginRight: 15 },
  title: { color: '#FFF', fontSize: 20, fontWeight: 'bold' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyText: { color: '#9FB0C3', fontSize: 16 },
  content: { padding: 20 },
  mapPlaceholder: { backgroundColor: '#122238', height: 250, borderRadius: 15, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#263C54', marginBottom: 20 },
  mapIcon: { fontSize: 50, marginBottom: 10 },
  mapText: { color: '#FFF', fontSize: 18, fontWeight: 'bold' },
  coords: { color: '#9FB0C3', fontSize: 14, marginTop: 5 },
  locationMessage: { color: '#F2C879', fontSize: 13, lineHeight: 19, marginBottom: 14 },
  navButton: { backgroundColor: '#E63946', padding: 18, borderRadius: 12, alignItems: 'center' },
  navButtonText: { color: '#FFF', fontSize: 16, fontWeight: 'bold' },
  note: { color: '#9FB0C3', fontSize: 12, lineHeight: 18, marginTop: 12, textAlign: 'center' },
});