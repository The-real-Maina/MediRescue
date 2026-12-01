import { useState } from 'react';
import {
  ActivityIndicator,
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

interface ApiResponse {
  message?: string;
  error?: string;
  demoOtp?: string;
}

async function postAuth(path: string, body: Record<string, string>) {
  const response = await fetch(`${API_BASE_URL}/auth/${path}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const text = await response.text();
  let data: ApiResponse;

  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Server returned an invalid response (${response.status}).`);
  }

  if (!response.ok) {
    throw new Error(
      data.error || data.message || `Request failed (${response.status}).`,
    );
  }

  return data;
}

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false);
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const requestCode = async () => {
    const digits = phone.replace(/\D/g, '');
    if (!/^0[17]\d{8}$/.test(digits) && !/^254[17]\d{8}$/.test(digits)) {
      setError('Enter a valid Kenyan mobile number, such as 0712345678.');
      return;
    }

    setLoading(true);
    setError('');
    setNotice('');
    try {
      const data = await postAuth('forgot-password/request-otp', {
        phone: phone.trim(),
      });
      setNotice(data.message || 'If an account exists, a reset code was sent.');
      setStep('reset');
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to request a reset code.',
      );
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async () => {
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the six-digit verification code.');
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 72) {
      setError('Your new password must be 8 to 72 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }

    setLoading(true);
    setError('');
    setNotice('');
    try {
      const data = await postAuth('forgot-password/reset', {
        phone: phone.trim(),
        otp: code,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setNotice(data.message || 'Password reset. You can now sign in.');
      router.replace({
        pathname: '/login',
        params: {
          role: 'patient',
          phone: phone.trim(),
          passwordReset: '1',
        },
      });
    } catch (resetError) {
      setError(
        resetError instanceof Error
          ? resetError.message
          : 'Unable to reset your password.',
      );
    } finally {
      setLoading(false);
    }
  };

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
            onPress={() => router.replace({ pathname: '/login', params: { role: 'patient' } })}
            style={styles.backButton}
            disabled={loading}
          >
            <Text style={styles.backText}>← Back to sign in</Text>
          </Pressable>

          <Text style={styles.eyebrow}>PATIENT ACCOUNT RECOVERY</Text>
          <Text style={styles.title}>
            {step === 'request' ? 'Forgot your password?' : 'Reset your password'}
          </Text>
          <Text style={styles.description}>
            {step === 'request'
              ? 'Enter the phone number on your patient account. We’ll send a one-time reset code by SMS.'
              : `Enter the six-digit code sent to ${phone.trim()} and choose a new password.`}
          </Text>

          {notice ? <Text style={styles.notice}>{notice}</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.form}>
            <Text style={styles.label}>PATIENT PHONE NUMBER</Text>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="0712345678 or +254712345678"
              placeholderTextColor="#718198"
              keyboardType="phone-pad"
              autoCapitalize="none"
              editable={!loading && step === 'request'}
            />

            {step === 'reset' && (
              <>
                <Text style={styles.label}>SIX-DIGIT SMS CODE</Text>
                <TextInput
                  style={styles.input}
                  value={code}
                  onChangeText={(value) =>
                    setCode(value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="Enter verification code"
                  placeholderTextColor="#718198"
                  keyboardType="number-pad"
                  maxLength={6}
                  editable={!loading}
                />
                <Text style={styles.label}>NEW PASSWORD</Text>
                <View style={styles.passwordContainer}>
                  <TextInput
                    style={[styles.input, styles.passwordInput]}
                    value={newPassword}
                    onChangeText={setNewPassword}
                    placeholder="Use 8 to 72 characters"
                    placeholderTextColor="#718198"
                    secureTextEntry={!passwordVisible}
                    autoCapitalize="none"
                    editable={!loading}
                  />
                  <Pressable
                    onPress={() => setPasswordVisible((visible) => !visible)}
                    disabled={loading}
                    accessibilityRole="button"
                    accessibilityLabel={passwordVisible ? 'Hide password' : 'Show password'}
                    style={styles.passwordToggle}
                  >
                    <Text style={styles.passwordToggleText}>
                      {passwordVisible ? 'Hide' : 'Show'}
                    </Text>
                  </Pressable>
                </View>
                <Text style={styles.label}>CONFIRM NEW PASSWORD</Text>
                <View style={styles.passwordContainer}>
                  <TextInput
                    style={[styles.input, styles.passwordInput]}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    placeholder="Enter your new password again"
                    placeholderTextColor="#718198"
                    secureTextEntry={!confirmPasswordVisible}
                    autoCapitalize="none"
                    editable={!loading}
                  />
                  <Pressable
                    onPress={() =>
                      setConfirmPasswordVisible((visible) => !visible)
                    }
                    disabled={loading}
                    accessibilityRole="button"
                    accessibilityLabel={
                      confirmPasswordVisible ? 'Hide password' : 'Show password'
                    }
                    style={styles.passwordToggle}
                  >
                    <Text style={styles.passwordToggleText}>
                      {confirmPasswordVisible ? 'Hide' : 'Show'}
                    </Text>
                  </Pressable>
                </View>
              </>
            )}

            <Pressable
              style={[styles.submitButton, loading && styles.disabled]}
              onPress={step === 'request' ? requestCode : resetPassword}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitText}>
                  {step === 'request' ? 'Send Reset Code' : 'Reset Password'}
                </Text>
              )}
            </Pressable>

            {step === 'reset' && (
              <Pressable
                onPress={() => {
                  setStep('request');
                  setCode('');
                  setError('');
                  setNotice('');
                }}
                disabled={loading}
              >
                <Text style={styles.secondaryAction}>Request a new code</Text>
              </Pressable>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#101D32' },
  keyboard: { flex: 1 },
  container: { flexGrow: 1, padding: 25, paddingTop: 16 },
  backButton: { alignSelf: 'flex-start', paddingVertical: 8, marginBottom: 46 },
  backText: { color: '#AAB9CB', fontSize: 13, fontWeight: '600' },
  eyebrow: {
    color: '#F06A73',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
  },
  title: { color: '#FFFFFF', fontSize: 31, lineHeight: 39, fontWeight: '900', marginTop: 12 },
  description: { color: '#AAB9CB', fontSize: 13, lineHeight: 21, marginTop: 12, marginBottom: 22 },
  form: { gap: 12 },
  label: { color: '#B9C9D9', fontSize: 10, fontWeight: '800', letterSpacing: 1.3, marginTop: 8 },
  input: {
    height: 55,
    backgroundColor: '#1B2B40',
    borderWidth: 1,
    borderColor: '#354960',
    borderRadius: 13,
    paddingHorizontal: 16,
    color: '#FFFFFF',
    fontSize: 14,
  },
  passwordContainer: {
    height: 55,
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
  notice: { color: '#45D483', backgroundColor: '#173E36', padding: 13, borderRadius: 10, marginBottom: 14 },
  error: { color: '#FF9CA4', backgroundColor: '#3A202A', padding: 13, borderRadius: 10, marginBottom: 14 },
  submitButton: {
    height: 55,
    backgroundColor: '#E63946',
    borderRadius: 13,
    marginTop: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.7 },
  submitText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  secondaryAction: { color: '#F05B66', textAlign: 'center', padding: 12, fontWeight: '700' },
});
