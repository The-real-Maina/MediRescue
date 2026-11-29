import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

const settingsItems = [
  {
    icon: 'person-outline' as const,
    title: 'Edit profile',
    description: 'Update your account details',
    route: '/edit-profile',
  },
  {
    icon: 'shield-checkmark-outline' as const,
    title: 'Security',
    description: 'Change your password and manage device security',
    route: '/security',
  },
  {
    icon: 'notifications-outline' as const,
    title: 'Notifications',
    description: 'View your MediRescue notifications',
    route: '/notification-center',
  },
] as const;

export default function SettingsScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Ionicons name="arrow-back" size={23} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.title}>Settings</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>
          Manage your profile, account security and notifications.
        </Text>

        <View style={styles.menu}>
          {settingsItems.map((item, index) => (
            <TouchableOpacity
              key={item.route}
              accessibilityRole="button"
              onPress={() => router.push(item.route)}
              style={[
                styles.menuItem,
                index === settingsItems.length - 1 && styles.lastMenuItem,
              ]}
            >
              <View style={styles.iconBox}>
                <Ionicons name={item.icon} size={21} color="#9FB0C3" />
              </View>
              <View style={styles.itemText}>
                <Text style={styles.itemTitle}>{item.title}</Text>
                <Text style={styles.itemDescription}>{item.description}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#9FB0C3" />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#081321' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#263C54',
  },
  backButton: { width: 30 },
  headerSpacer: { width: 30 },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: 'bold' },
  content: { padding: 20 },
  intro: { color: '#9FB0C3', fontSize: 14, lineHeight: 21, marginBottom: 18 },
  menu: {
    backgroundColor: '#122238',
    borderWidth: 1,
    borderColor: '#263C54',
    borderRadius: 15,
    overflow: 'hidden',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#263C54',
    gap: 13,
  },
  lastMenuItem: { borderBottomWidth: 0 },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#1A304A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemText: { flex: 1 },
  itemTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  itemDescription: { color: '#9FB0C3', fontSize: 12, marginTop: 4 },
});
