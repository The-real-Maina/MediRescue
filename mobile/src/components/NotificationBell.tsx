import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { API_BASE_URL } from '@/constants/api';
import { useAuth } from '@/services/AuthContext';

export function NotificationBell() {
  const router = useRouter();
  const { token } = useAuth();
  const [count, setCount] = useState(0);

  const loadCount = useCallback(async () => {
    if (!token) return;
    const response = await fetch(`${API_BASE_URL}/notifications/unread-count`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.ok) {
      const data = await response.json();
      setCount(Number(data.count || 0));
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      loadCount();
    }, [loadCount]),
  );

  return (
    <Pressable
      style={styles.button}
      onPress={() => router.push('/notification-center')}
      accessibilityLabel={`${count} unread notifications`}
    >
      <Text style={styles.icon}>🔔</Text>
      {count > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{count > 99 ? '99+' : count}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#1A304A',
    borderWidth: 1,
    borderColor: '#263C54',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { fontSize: 18 },
  badge: {
    position: 'absolute',
    right: -4,
    top: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#E63946',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900' },
});
