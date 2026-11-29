import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';

import { API_BASE_URL } from '@/constants/api';
import { useAuth } from '@/services/AuthContext';

interface NotificationItem {
  id: number;
  case_id: number | null;
  type: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

export default function NotificationCenter() {
  const router = useRouter();
  const { token } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    const response = await fetch(`${API_BASE_URL}/notifications`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.ok) setItems(await response.json());
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      load().finally(() => setLoading(false));
    }, [load]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const openItem = async (item: NotificationItem) => {
    if (!token) return;
    await fetch(`${API_BASE_URL}/notifications/${item.id}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
    });
    setItems((current) =>
      current.map((entry) =>
        entry.id === item.id ? { ...entry, is_read: true } : entry,
      ),
    );
    if (item.case_id) router.push('/case-details');
  };

  const markAllRead = async () => {
    if (!token) return;
    await fetch(`${API_BASE_URL}/notifications/read-all`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
    });
    setItems((current) =>
      current.map((item) => ({ ...item, is_read: true })),
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Notifications</Text>
        <Pressable onPress={markAllRead}>
          <Text style={styles.markRead}>Mark all read</Text>
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator color="#E63946" style={{ marginTop: 30 }} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refresh} />
          }
        >
          {items.length === 0 ? (
            <Text style={styles.empty}>No notifications yet.</Text>
          ) : (
            items.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => openItem(item)}
                style={[
                  styles.card,
                  !item.is_read && styles.unreadCard,
                ]}
              >
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  {!item.is_read && <View style={styles.dot} />}
                </View>
                <Text style={styles.body}>{item.body}</Text>
                <Text style={styles.time}>
                  {new Date(item.created_at).toLocaleString()}
                </Text>
              </Pressable>
            ))
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#081321' },
  header: {
    minHeight: 68,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: { width: 76 },
  backText: { color: '#AAB9CB', fontWeight: '700' },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  markRead: { color: '#F05B66', fontSize: 12, fontWeight: '700' },
  list: { padding: 16, gap: 10 },
  empty: { color: '#9FB0C3', textAlign: 'center', marginTop: 40 },
  card: {
    backgroundColor: '#122238',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#263C54',
    padding: 15,
  },
  unreadCard: { borderColor: '#E63946' },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E63946',
  },
  body: { color: '#C2CEDA', marginTop: 7, lineHeight: 20 },
  time: { color: '#718198', marginTop: 10, fontSize: 11 },
});
