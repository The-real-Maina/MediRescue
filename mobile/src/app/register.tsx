import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { API_BASE_URL } from '@/constants/api';
import GoogleSignInButton from '@/components/GoogleSignInButton';
import { authStorage } from '@/services/authStorage';
import { useAuth } from '@/services/AuthContext';

interface ApiResponse {
  message?: string;
  error?: string;
  token?: string;
  challengeId?: number;
  channel?: 'email' | 'sms';
  user?: {
    id: number;
    name: string;
    role: string;
    hospital_id: number | null;
  };
}

export default function RegisterScreen() {
  const router = useRouter();
  const { refreshSession } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [contactMethod, setContactMethod] = useState<'email' | 'phone' | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false);
  const [code, setCode] = useState('');
  const [challengeId, setChallengeId] = useState<number | null>(null);
  const [otpChannel, setOtpChannel] = useState<'email' | 'sms'>('email');
  const [otpRequested, setOtpRequested] = useState(false);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  const requestOtp = async () => {
    const cleanName = name.trim();
    const cleanPhone = contactMethod === 'phone' ? phone.trim() : '';
    const cleanEmail = contactMethod === 'email' ? email.trim() : '';

    if (!contactMethod) {
      Alert.alert(
        'Choose a sign-up method',
        'Select whether to register with email or phone.',
      );
      return;
    }
    if (!cleanName || (!cleanEmail && !cleanPhone) || !password || !confirmPassword) {
      Alert.alert(
        'Missing information',
        'Enter your name, the selected contact method, and a password.',
      );
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      Alert.alert('Invalid email', 'Enter a valid email address.');
      return;
    }
    const phoneDigits = cleanPhone.replace(/[\s()-]/g, '');
    if (cleanPhone && !/^(?:\+?254|0)[17]\d{8}$/.test(phoneDigits)) {
      Alert.alert(
        'Invalid phone number',
        'Enter a valid Kenyan number, such as 0712345678.',
      );
      return;
    }
    if (password.length < 8 || password.length > 72) {
      Alert.alert('Invalid password', 'Use 8 to 72 characters.');
      return;
    }
    if (password !== confirmPassword) {
      Alert.alert('Passwords do not match', 'Check your password entries.');
      return;
    }

    setLoading(true);
    setNotice('');
    try {
      const response = await fetch(`${API_BASE_URL}/auth/register/patient/request-otp`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail || undefined,
          phone: cleanPhone || undefined,
          password,
          confirmPassword,
        }),
      });
      const data = (await response.json()) as ApiResponse;
      if (!response.ok) {
        throw new Error(data.error || 'Could not request a verification code.');
      }

      if (!data.challengeId) {
        throw new Error('The server did not return a registration challenge.');
      }
      setOtpRequested(true);
      setChallengeId(data.challengeId);
      setOtpChannel(data.channel || (cleanEmail ? 'email' : 'sms'));
      setNotice(data.message || 'Check your email or SMS for the verification code.');
    } catch (error) {
      Alert.alert(
        'Could not start registration',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  const verifyOtp = async () => {
    const cleanCode = code.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      Alert.alert('Invalid code', 'Enter the six-digit verification code.');
      return;
    }
    if (!challengeId) {
      Alert.alert('Registration expired', 'Request a new verification code.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth/register/patient/verify-otp`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ challengeId, code: cleanCode }),
      });
      const data = (await response.json()) as ApiResponse;
      if (!response.ok) {
        throw new Error(data.error || 'Contact verification failed.');
      }

      router.replace({
        pathname: '/login',
        params: {
          role: 'patient',
          phone: email.trim() || phone.trim(),
          registered: '1',
        },
      });
    } catch (error) {
      Alert.alert(
        'Could not verify contact',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleIdToken = async (idToken: string) => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth/google`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ idToken, role: 'patient' }),
      });
      const data = (await response.json()) as ApiResponse;
      if (!response.ok) {
        throw new Error(data.error || 'Google sign-in failed.');
      }
      if (!data.token || !data.user) {
        throw new Error('The server returned an incomplete Google session.');
      }
      await authStorage.saveSession(data.token, data.user);
      await refreshSession();
      router.replace('/patient-dashboard');
    } catch (error) {
      Alert.alert(
        'Google sign-in unsuccessful',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  const renderField = (
    label: string,
    value: string,
    onChangeText: (value: string) => void,
    options: {
      placeholder: string;
      secure?: boolean;
      visible?: boolean;
      onToggleVisibility?: () => void;
      keyboardType?: 'default' | 'phone-pad' | 'email-address';
      editable?: boolean;
    },
  ) => (
    <>
      <Text style={styles.label}>{label}</Text>
      {options.secure ? (
        <View style={styles.passwordContainer}>
          <TextInput
            style={[styles.input, styles.passwordInput]}
            value={value}
            onChangeText={onChangeText}
            placeholder={options.placeholder}
            placeholderTextColor="#718198"
            secureTextEntry={!options.visible}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!loading && options.editable !== false}
          />
          <Pressable
            onPress={options.onToggleVisibility}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel={options.visible ? 'Hide password' : 'Show password'}
            style={styles.passwordToggle}
          >
            <Text style={styles.passwordToggleText}>
              {options.visible ? 'Hide' : 'Show'}
            </Text>
          </Pressable>
        </View>
      ) : (
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          placeholder={options.placeholder}
          placeholderTextColor="#718198"
          keyboardType={options.keyboardType || 'default'}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!loading && options.editable !== false}
        />
      )}
    </>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            onPress={() => router.back()}
            style={styles.backButton}
            disabled={loading}
          >
            <Text style={styles.backText}>← Back</Text>
          </Pressable>

          <View style={styles.brand}>
            <View style={styles.logo}>
              <Text style={styles.logoText}>✚</Text>
            </View>
            <View>
              <Text style={styles.brandName}>MediRescue</Text>
              <Text style={styles.brandSubtitle}>PATIENT REGISTRATION</Text>
            </View>
          </View>

          <View style={styles.hero}>
            <Text style={styles.title}>
              {otpRequested ? 'Verify your contact.' : 'Create your account.'}
            </Text>
            <Text style={styles.description}>
              {otpRequested
                ? `Enter the six-digit code sent to ${otpChannel === 'email' ? email.trim() : phone.trim()}.`
                : 'Choose one sign-up method. We will send a verification code to the email address or phone number you provide.'}
            </Text>
          </View>

          {!otpRequested ? (
            <View style={styles.form}>
              {renderField('FULL NAME', name, setName, {
                placeholder: 'Your full name',
              })}
              <Text style={styles.label}>SIGN UP WITH *</Text>
              <View style={styles.methodOptions}>
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: contactMethod === 'email' }}
                  onPress={() => {
                    setContactMethod('email');
                    setPhone('');
                  }}
                  disabled={loading}
                  style={[
                    styles.methodButton,
                    contactMethod === 'email' && styles.methodButtonSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.methodButtonText,
                      contactMethod === 'email' && styles.methodButtonTextSelected,
                    ]}
                  >
                    Use email
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: contactMethod === 'phone' }}
                  onPress={() => {
                    setContactMethod('phone');
                    setEmail('');
                  }}
                  disabled={loading}
                  style={[
                    styles.methodButton,
                    contactMethod === 'phone' && styles.methodButtonSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.methodButtonText,
                      contactMethod === 'phone' && styles.methodButtonTextSelected,
                    ]}
                  >
                    Use phone
                  </Text>
                </Pressable>
              </View>
              {contactMethod === 'email' &&
                renderField('EMAIL ADDRESS *', email, setEmail, {
                  placeholder: 'you@example.com',
                  keyboardType: 'email-address',
                })}
              {contactMethod === 'phone' &&
                renderField('PHONE NUMBER *', phone, setPhone, {
                  placeholder: '+254 7XX XXX XXX',
                  keyboardType: 'phone-pad',
                })}
              {renderField('PASSWORD', password, setPassword, {
                placeholder: '8 to 72 characters',
                secure: true,
                visible: passwordVisible,
                onToggleVisibility: () =>
                  setPasswordVisible((visible) => !visible),
              })}
              {renderField('CONFIRM PASSWORD', confirmPassword, setConfirmPassword, {
                placeholder: 'Enter your password again',
                secure: true,
                visible: confirmPasswordVisible,
                onToggleVisibility: () =>
                  setConfirmPasswordVisible((visible) => !visible),
              })}
            </View>
          ) : (
            <View style={styles.form}>
              {notice ? <Text style={styles.notice}>{notice}</Text> : null}
              {renderField('VERIFICATION CODE', code, setCode, {
                placeholder: '6-digit code',
                keyboardType: 'phone-pad',
              })}
              <Pressable
                onPress={() => {
                  setOtpRequested(false);
                  setCode('');
                  setNotice('');
                }}
                disabled={loading}
              >
                <Text style={styles.secondaryAction}>Edit registration details</Text>
              </Pressable>
            </View>
          )}

          <Pressable
            style={[styles.submitButton, loading && styles.disabledButton]}
            onPress={otpRequested ? verifyOtp : requestOtp}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitText}>
                {otpRequested ? 'Verify & Create Account' : 'Send Verification Code'}
              </Text>
            )}
          </Pressable>

          {!otpRequested && (
            <Pressable
              onPress={() =>
                router.replace({ pathname: '/login', params: { role: 'patient' } })
              }
              disabled={loading}
            >
              <Text style={styles.loginLink}>
                Already have an account? <Text style={styles.loginHighlight}>Sign in</Text>
              </Text>
            </Pressable>
          )}
          {!otpRequested && (
            <GoogleSignInButton
              onIdToken={handleGoogleIdToken}
              onError={(message) => Alert.alert('Google sign-in failed', message)}
              disabled={loading}
            />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#101D32' },
  keyboard: { flex: 1 },
  container: {
    flexGrow: 1,
    paddingHorizontal: 25,
    paddingTop: 15,
    paddingBottom: 30,
  },
  backButton: { alignSelf: 'flex-start', paddingVertical: 8 },
  backText: { color: '#AAB9CB', fontSize: 13, fontWeight: '600' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 25 },
  logo: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: '#E63946',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: { color: '#FFFFFF', fontSize: 25, fontWeight: '900' },
  brandName: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  brandSubtitle: {
    color: '#91A3BA',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginTop: 3,
  },
  hero: { marginTop: 44, marginBottom: 25 },
  title: { color: '#FFFFFF', fontSize: 30, lineHeight: 38, fontWeight: '900' },
  description: { color: '#AAB9CB', fontSize: 13, lineHeight: 21, marginTop: 10 },
  form: { gap: 10 },
  methodOptions: { flexDirection: 'row', gap: 12 },
  methodButton: {
    minHeight: 48,
    flex: 1,
    borderWidth: 1,
    borderColor: '#354960',
    borderRadius: 12,
    backgroundColor: '#1B2B40',
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodButtonSelected: {
    backgroundColor: '#E63946',
    borderColor: '#E63946',
  },
  methodButtonText: { color: '#B9C9D9', fontSize: 13, fontWeight: '700' },
  methodButtonTextSelected: { color: '#FFFFFF' },
  label: {
    color: '#B9C9D9',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.3,
    marginTop: 7,
  },
  input: {
    height: 53,
    backgroundColor: '#1B2B40',
    borderWidth: 1,
    borderColor: '#354960',
    borderRadius: 13,
    paddingHorizontal: 16,
    color: '#FFFFFF',
    fontSize: 14,
  },
  passwordContainer: {
    height: 53,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1B2B40',
    borderWidth: 1,
    borderColor: '#354960',
    borderRadius: 13,
  },
  passwordInput: {
    flex: 1,
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  passwordToggle: { paddingHorizontal: 15, paddingVertical: 12 },
  passwordToggleText: { color: '#F05B66', fontSize: 12, fontWeight: '800' },
  notice: { color: '#AAB9CB', fontSize: 13, lineHeight: 20, marginBottom: 4 },
  secondaryAction: {
    color: '#F05B66',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    padding: 8,
  },
  submitButton: {
    height: 55,
    backgroundColor: '#E63946',
    borderRadius: 13,
    marginTop: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: { opacity: 0.7 },
  submitText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  loginLink: {
    color: '#AAB9CB',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 22,
  },
  loginHighlight: { color: '#F05B66', fontWeight: '800' },
});
