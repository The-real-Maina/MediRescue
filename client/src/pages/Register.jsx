import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ThemeToggle from '../components/ThemeToggle'
import GoogleSignInButton from '../components/GoogleSignInButton'
import { API_URL as API_BASE_URL } from '../config'

const API_URL = `${API_BASE_URL}/auth`

const initialForm = {
  name: '',
  email: '',
  phone: '',
  password: '',
  confirmPassword: ''
}

const styles = {
  page: {
    minHeight: '100vh',
    background: 'var(--bg)',
    color: 'var(--text)',
    fontFamily: "'Segoe UI', Arial, sans-serif",
    padding: '32px 16px',
    boxSizing: 'border-box'
  },
  container: {
    maxWidth: 1100,
    margin: '0 auto',
    background: 'var(--surface)',
    borderRadius: 20,
    overflow: 'hidden',
    boxShadow: 'var(--shadow-modal)',
    border: '1px solid var(--border)'
  },
  // The header stays dark in both themes
  header: {
    background: 'linear-gradient(135deg, #10243a, #173b58)',
    padding: '30px clamp(20px, 5vw, 48px)',
    color: '#ffffff',
    borderBottom: '4px solid #dc2626'
  },
  content: {
    padding: 'clamp(22px, 5vw, 48px)'
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
    gap: '20px 24px'
  },
  label: {
    display: 'block',
    marginBottom: 8,
    fontSize: 13,
    fontWeight: 700,
    color: 'var(--text)'
  },
  input: {
    width: '100%',
    minHeight: 48,
    padding: '12px 14px',
    borderRadius: 10,
    border: '1px solid var(--input-border)',
    background: 'var(--input-bg)',
    color: 'var(--text)',
    fontFamily: 'inherit',
    fontSize: 14,
    boxSizing: 'border-box',
    outlineColor: 'var(--primary)'
  },
  section: {
    marginTop: 30,
    paddingTop: 25,
    borderTop: '1px solid var(--border)'
  },
  sectionTitle: {
    margin: '0 0 8px',
    color: 'var(--heading)',
    fontSize: 19,
    fontWeight: 800
  },
  sectionDescription: {
    margin: '0 0 22px',
    color: 'var(--text-muted)',
    fontSize: 13,
    lineHeight: 1.6
  },
  submit: {
    border: 'none',
    background: 'var(--primary)',
    color: 'var(--text-on-primary)',
    padding: '15px 26px',
    borderRadius: 10,
    fontWeight: 800,
    fontSize: 14,
    cursor: 'pointer',
    fontFamily: 'inherit'
  }
}

function Register() {
  const navigate = useNavigate()

  const [form, setForm] = useState(initialForm)
  const [contactMethod, setContactMethod] = useState('')
  const [otp, setOtp] = useState('')
  const [otpStep, setOtpStep] = useState(false)
  const [challengeId, setChallengeId] = useState(null)
  const [otpChannel, setOtpChannel] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const handleChange = (event) => {
    const { name, value } = event.target

    setForm((current) => ({
      ...current,
      [name]: value
    }))
  }

  const chooseContactMethod = (method) => {
    setContactMethod(method)
    setForm((current) => ({
      ...current,
      email: method === 'email' ? current.email : '',
      phone: method === 'phone' ? current.phone : ''
    }))
  }

  const requestOtp = async (event) => {
    event.preventDefault()

    if (loading) return

    setError('')
    setMessage('')

    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    if (form.password.length < 8 || form.password.length > 72) {
      setError('Password must contain 8 to 72 characters.')
      return
    }

    if (!contactMethod) {
      setError('Choose whether to register with email or phone.')
      return
    }

    const email = contactMethod === 'email' ? form.email.trim() : ''
    const phone = contactMethod === 'phone' ? form.phone.trim() : ''

    if (!form.name.trim() || (!email && !phone)) {
      setError('Enter your full name and the selected contact method.')
      return
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Enter a valid email address.')
      return
    }

    const normalizedPhone = phone.replace(/[\s()-]/g, '')
    if (phone && !/^(?:\+?254|0)[17]\d{8}$/.test(normalizedPhone)) {
      setError('Enter a valid Kenyan number, such as 0712345678.')
      return
    }

    setLoading(true)

    try {
      const response = await fetch(`${API_URL}/register/patient/request-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: form.name.trim(),
          email: email || undefined,
          phone: phone || undefined,
          password: form.password,
          confirmPassword: form.confirmPassword
        })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Could not request verification code.')
      }

      setChallengeId(data.challengeId)
      setOtpChannel(data.channel || (contactMethod === 'email' ? 'email' : 'sms'))
      setOtpStep(true)
      setMessage(
        data.message ||
        'Verification code requested. Check your email or SMS.'
      )
    } catch (err) {
      setError(err.message || 'Unable to request verification code.')
    } finally {
      setLoading(false)
    }
  }

  const verifyOtp = async (event) => {
    event.preventDefault()

    if (loading) return

    setError('')
    setMessage('')

    if (!/^\d{6}$/.test(otp)) {
      setError('Enter the six-digit verification code.')
      return
    }

    setLoading(true)

    try {
      const response = await fetch(`${API_URL}/register/patient/verify-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          challengeId,
          code: otp
        })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Contact verification failed.')
      }

      navigate('/login', {
        replace: true,
        state: {
          registrationSuccess: true
        }
      })
    } catch (err) {
      setError(err.message || 'Unable to verify your contact.')
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleCredential = async credential => {
    if (loading) return
    setError('')
    setLoading(true)
    try {
      const response = await fetch(`${API_URL}/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: credential, role: 'patient' })
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Google sign-in failed.')
      }
      if (!data.token || !data.user) {
        throw new Error('The server returned an incomplete Google session.')
      }
      localStorage.setItem('medirescue_last_activity', String(Date.now()))
      localStorage.setItem('medirescue_token', data.token)
      localStorage.setItem('medirescue_user', JSON.stringify(data.user))
      navigate('/patient-dashboard', { replace: true })
    } catch (err) {
      setError(err.message || 'Google sign-in failed.')
    } finally {
      setLoading(false)
    }
  }

  const renderInput = (label, name, options = {}) => (
    <div>
      <label htmlFor={`register-${name}`} style={styles.label}>
        {label}
      </label>

      <input
        id={`register-${name}`}
        name={name}
        type={options.type || 'text'}
        value={form[name]}
        onChange={handleChange}
        placeholder={options.placeholder || ''}
        autoComplete={options.autoComplete}
        minLength={options.minLength}
        required={options.required !== false}
        disabled={loading || otpStep}
        style={{
          ...styles.input,
          background: otpStep ? 'var(--surface-alt)' : 'var(--input-bg)'
        }}
      />
    </div>
  )

  return (
    <div style={styles.page}>
      <ThemeToggle floating />

      <main style={styles.container}>
        <header style={styles.header}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 15
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  background: '#dc2626',
                  width: 46,
                  height: 46,
                  borderRadius: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 27,
                  fontWeight: 800
                }}
              >
                ✚
              </div>

              <div>
                <div style={{ fontSize: 26, fontWeight: 800 }}>
                  MediRescue
                </div>

                <div
                  style={{
                    fontSize: 10,
                    letterSpacing: 2,
                    color: '#cbd5e1',
                    marginTop: 3
                  }}
                >
                  EMERGENCY RESPONSE SYSTEM
                </div>
              </div>
            </div>

            <Link
              to="/login"
              style={{
                color: '#ffffff',
                textDecoration: 'none',
                border: '1px solid #64748b',
                padding: '10px 16px',
                borderRadius: 9,
                fontSize: 13,
                fontWeight: 700
              }}
            >
              Sign In →
            </Link>
          </div>

          <div style={{ marginTop: 35 }}>
            <p
              style={{
                color: '#fca5a5',
                fontSize: 11,
                letterSpacing: 2,
                fontWeight: 800,
                margin: '0 0 12px'
              }}
            >
              PATIENT REGISTRATION
            </p>

            <h1
              style={{
                fontSize: 'clamp(27px, 4vw, 38px)',
                margin: '0 0 12px',
                color: '#ffffff'
              }}
            >
              {otpStep ? 'Verify Your Contact' : 'Create Your Patient Account'}
            </h1>

            <p
              style={{
                color: '#cbd5e1',
                fontSize: 14,
                lineHeight: 1.7,
                maxWidth: 650,
                margin: 0
              }}
            >
              {otpStep
                ? `Enter the six-digit code sent by ${otpChannel === 'email' ? 'email' : 'SMS'}. Your account will be created after successful verification.`
                : 'Choose one sign-up method. We will send a verification code to the email address or phone number you provide.'}
            </p>
          </div>
        </header>

        <div style={styles.content}>
          <div style={{ marginBottom: 25 }}>
            <h2
              style={{
                margin: '0 0 7px',
                fontSize: 23,
                color: 'var(--heading)'
              }}
            >
              {otpStep               ? 'Contact Verification' : 'Patient Information'}
            </h2>

            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>
              {otpStep
                ? 'Check the destination shown in the message above and enter your verification code.'
                : 'Complete the details below to begin registration.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              style={{
                background: 'var(--danger-soft)',
                border: '1px solid var(--danger-border)',
                color: 'var(--danger)',
                padding: 15,
                borderRadius: 10,
                marginBottom: 24,
                fontSize: 13
              }}
            >
              {error}
            </div>
          )}

          {message && (
            <div
              role="status"
              style={{
                background: 'var(--success-soft)',
                border: '1px solid var(--success-border)',
                color: 'var(--success-text)',
                padding: 15,
                borderRadius: 10,
                marginBottom: 24,
                fontSize: 13
              }}
            >
              {message}
            </div>
          )}

          {!otpStep ? (
            <form onSubmit={requestOtp}>
              <div style={styles.grid}>
                {renderInput('Full Name *', 'name', {
                  placeholder: 'Enter your full name',
                  autoComplete: 'name'
                })}

                <div style={{ gridColumn: '1 / -1' }}>
                  <span id="register-contact-method-label" style={styles.label}>
                    Sign-up method *
                  </span>
                  <div
                    role="group"
                    aria-labelledby="register-contact-method-label"
                    style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}
                  >
                    {[
                      ['email', 'Use email'],
                      ['phone', 'Use phone']
                    ].map(([method, label]) => {
                      const selected = contactMethod === method
                      return (
                        <button
                          key={method}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => chooseContactMethod(method)}
                          disabled={loading}
                          style={{
                            ...styles.submit,
                            minWidth: 140,
                            padding: '12px 18px',
                            background: selected ? 'var(--primary)' : 'var(--surface-alt)',
                            color: selected ? 'var(--text-on-primary)' : 'var(--text)',
                            border: `1px solid ${selected ? 'var(--primary)' : 'var(--input-border)'}`,
                            cursor: loading ? 'not-allowed' : 'pointer'
                          }}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {contactMethod === 'email' &&
                  renderInput('Email Address *', 'email', {
                    type: 'email',
                    placeholder: 'you@example.com',
                    autoComplete: 'email'
                  })}

                {contactMethod === 'phone' &&
                  renderInput('Phone Number *', 'phone', {
                    type: 'tel',
                    placeholder: 'e.g. 0712345678',
                    autoComplete: 'tel'
                  })}
              </div>

              <section style={styles.section}>
                <h3 style={styles.sectionTitle}>Account Security</h3>

                <p style={styles.sectionDescription}>
                  Set a password with 8 to 72 characters to protect your account.
                </p>

                <div style={styles.grid}>
                  <div>
                    <label htmlFor="register-password" style={styles.label}>
                      Password *
                    </label>

                    <input
                      id="register-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      value={form.password}
                      onChange={handleChange}
                      placeholder="Create a password"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={72}
                      required
                      disabled={loading}
                      style={styles.input}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="register-confirmPassword"
                      style={styles.label}
                    >
                      Confirm Password *
                    </label>

                    <input
                      id="register-confirmPassword"
                      name="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      value={form.confirmPassword}
                      onChange={handleChange}
                      placeholder="Re-enter your password"
                      autoComplete="new-password"
                      required
                      disabled={loading}
                      style={styles.input}
                    />
                  </div>
                </div>

                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    marginTop: 15,
                    color: 'var(--text-muted)',
                    fontSize: 13,
                    cursor: 'pointer'
                  }}
                >
                  <input
                    type="checkbox"
                    checked={showPassword}
                    onChange={(event) =>
                      setShowPassword(event.target.checked)
                    }
                  />
                  Show passwords
                </label>
              </section>

              <p
                style={{
                  margin: '28px 0 0',
                  color: 'var(--text-muted)',
                  fontSize: 13,
                  lineHeight: 1.6
                }}
              >
                Your account will only be created after email or phone verification.
              </p>

              <div
                style={{
                  marginTop: 35,
                  paddingTop: 25,
                  borderTop: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 18
                }}
              >
                <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                  Already registered?{' '}
                  <Link
                    to="/login"
                    style={{
                      color: 'var(--primary-text)',
                      fontWeight: 800,
                      textDecoration: 'none'
                    }}
                  >
                    Sign In
                  </Link>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    ...styles.submit,
                    opacity: loading ? 0.7 : 1,
                    cursor: loading ? 'not-allowed' : 'pointer'
                  }}
                >
                  {loading ? 'Requesting Code...' : 'Send Verification Code →'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={verifyOtp}>
              <div>
                <label htmlFor="register-otp" style={styles.label}>
                  Six-Digit Verification Code *
                </label>

                <input
                  id="register-otp"
                  name="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={otp}
                  onChange={(event) =>
                    setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="Enter 6-digit code"
                  style={{
                    ...styles.input,
                    maxWidth: 360,
                    letterSpacing: 6,
                    fontSize: 20,
                    textAlign: 'center'
                  }}
                />
              </div>

              <p
                style={{
                  marginTop: 16,
                  color: 'var(--text-muted)',
                  fontSize: 13,
                  lineHeight: 1.6
                }}
              >
                The code expires after 10 minutes. If it expires, go back and request a new code.
              </p>

              <div
                style={{
                  marginTop: 30,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 18
                }}
              >
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setOtpStep(false)
                    setOtp('')
                    setError('')
                    setMessage('')
                  }}
                  style={{
                    ...styles.submit,
                    background: 'var(--surface-alt)',
                    color: 'var(--heading)',
                    border: '1px solid var(--border)'
                  }}
                >
                  ← Back
                </button>

                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    ...styles.submit,
                    opacity: loading ? 0.7 : 1,
                    cursor: loading ? 'not-allowed' : 'pointer'
                  }}
                >
                  {loading ? 'Verifying...' : 'Verify & Create Account →'}
                </button>
              </div>
            </form>
          )}

          {!otpStep && (
            <div style={{ marginTop: 18 }}>
              {import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID ? (
                <GoogleSignInButton
                  clientId={import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID}
                  onCredential={handleGoogleCredential}
                  onError={setError}
                  disabled={loading}
                />
              ) : (
                <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
                  Google sign-up will appear after VITE_GOOGLE_WEB_CLIENT_ID is configured.
                </p>
              )}
            </div>
          )}

          <div style={{ textAlign: 'center', marginTop: 30 }}>
            <Link
              to="/"
              style={{
                color: 'var(--text-muted)',
                fontSize: 13,
                fontWeight: 700,
                textDecoration: 'none'
              }}
            >
              ← Back to Homepage
            </Link>
          </div>
        </div>
      </main>
    </div>
  )
}

export default Register