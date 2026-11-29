import { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import Home from './pages/Home'
import Login from './pages/Login'
import Register from './pages/Register'
import ChangePassword from './pages/ChangePassword'
import PatientDashboard from './pages/PatientDashboard'
import EmergencyRequest from './pages/EmergencyRequest'
import MyCases from './pages/MyCases'
import PayNow from './pages/PayNow'
import HealthProfile from './pages/HealthProfile'
import StaffDashboard from './pages/StaffDashboard'
import DriverDashboard from './pages/DriverDashboard'
import HospitalAdminDashboard from './pages/HospitalAdminDashboard'
import HospitalAdminTeam from './pages/HospitalAdminTeam'
import AdminDisputes from './pages/AdminDisputes' // ADDED THIS IMPORT
import AdminDashboard from './pages/AdminDashboard'
import HospitalManagement from './pages/HospitalManagement'
import EmergencyMonitoring from './pages/EmergencyMonitoring'
import AmbulanceManagement from './pages/AmbulanceManagement'
import StaffManagement from './pages/StaffManagement'
import PatientManagement from './pages/PatientManagement'
import PaymentManagement from './pages/PaymentManagement'
import SettlementManagement from './pages/SettlementManagement'
import HospitalSettlements from './pages/HospitalSettlements'
import ProtectedRoute from './components/ProtectedRoute'
import ThemeToggle from './components/ThemeToggle'
import DashboardLayout from './layouts/DashboardLayout'

const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000
const ACTIVITY_STORAGE_KEY = 'medirescue_last_activity'

function InactivityLogout() {
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    let timeoutId
    let lastActivityAt = 0
    let lastPersistedActivityAt = 0
    let lastTimerRefreshAt = 0

    const readLastActivity = () => {
      const timestamp = Number(localStorage.getItem(ACTIVITY_STORAGE_KEY))
      return Number.isFinite(timestamp) && timestamp > 0
        ? Math.min(timestamp, Date.now())
        : 0
    }

    const syncLastActivity = () => {
      const storedActivityAt = readLastActivity()
      if (storedActivityAt > lastActivityAt) {
        lastActivityAt = storedActivityAt
        lastPersistedActivityAt = storedActivityAt
      }
    }

    const expireSession = () => {
      window.clearTimeout(timeoutId)
      localStorage.removeItem('medirescue_token')
      localStorage.removeItem('medirescue_user')
      localStorage.removeItem(ACTIVITY_STORAGE_KEY)
      navigate('/login', {
        replace: true,
        state: { sessionExpired: true }
      })
    }

    const scheduleLogoutCheck = () => {
      window.clearTimeout(timeoutId)

      if (!localStorage.getItem('medirescue_token')) return

      syncLastActivity()

      const remainingMs = INACTIVITY_TIMEOUT_MS - (Date.now() - lastActivityAt)
      if (remainingMs <= 0) {
        expireSession()
        return
      }

      timeoutId = window.setTimeout(scheduleLogoutCheck, remainingMs)
    }

    const recordActivity = () => {
      if (!localStorage.getItem('medirescue_token')) return

      const now = Date.now()
      syncLastActivity()
      if (now - lastActivityAt >= INACTIVITY_TIMEOUT_MS) {
        expireSession()
        return
      }

      lastActivityAt = now
      if (now - lastPersistedActivityAt >= 5000) {
        localStorage.setItem(ACTIVITY_STORAGE_KEY, String(now))
        lastPersistedActivityAt = now
      }

      if (now - lastTimerRefreshAt >= 1000) {
        lastTimerRefreshAt = now
        scheduleLogoutCheck()
      }
    }

    const handleStorageChange = event => {
      if (event.key === 'medirescue_token') {
        if (!event.newValue) {
          window.clearTimeout(timeoutId)
          if (location.pathname !== '/login') {
            navigate('/login', { replace: true })
          }
          return
        }

        lastActivityAt = readLastActivity() || Date.now()
        lastPersistedActivityAt = lastActivityAt
        if (!readLastActivity()) {
          localStorage.setItem(ACTIVITY_STORAGE_KEY, String(lastActivityAt))
        }
      }

      if (event.key === 'medirescue_token' || event.key === ACTIVITY_STORAGE_KEY) {
        scheduleLogoutCheck()
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') scheduleLogoutCheck()
    }

    const initialActivityAt = readLastActivity()
    if (localStorage.getItem('medirescue_token')) {
      lastActivityAt = initialActivityAt || Date.now()
      lastPersistedActivityAt = lastActivityAt
      if (!initialActivityAt) {
        localStorage.setItem(ACTIVITY_STORAGE_KEY, String(lastActivityAt))
      }
      scheduleLogoutCheck()
    }

    window.addEventListener('pointerdown', recordActivity, { passive: true })
    window.addEventListener('keydown', recordActivity)
    window.addEventListener('mousemove', recordActivity, { passive: true })
    window.addEventListener('scroll', recordActivity, { passive: true })
    window.addEventListener('touchstart', recordActivity, { passive: true })
    window.addEventListener('wheel', recordActivity, { passive: true })
    window.addEventListener('storage', handleStorageChange)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.clearTimeout(timeoutId)
      window.removeEventListener('pointerdown', recordActivity)
      window.removeEventListener('keydown', recordActivity)
      window.removeEventListener('mousemove', recordActivity)
      window.removeEventListener('scroll', recordActivity)
      window.removeEventListener('touchstart', recordActivity)
      window.removeEventListener('wheel', recordActivity)
      window.removeEventListener('storage', handleStorageChange)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [location.pathname, navigate])

  return null
}

// Sends a logged-in user to the Change Password page whenever their
// account is flagged must_change_password (new account or admin reset).
function ForcePasswordChange() {
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    let user = null
    try { user = JSON.parse(localStorage.getItem('medirescue_user') || 'null') }
    catch { user = null }

    const token = localStorage.getItem('medirescue_token')

    if (
      token &&
      user?.must_change_password &&
      location.pathname !== '/change-password'
    ) {
      navigate('/change-password', { replace: true })
    }
  }, [location.pathname, navigate])

  return null
}

// The Home page has no toggle of its own, so show one there.
// Login, Register and the dashboards already render their own.
function HomeThemeToggle() {
  const location = useLocation()
  return location.pathname === '/' ? <ThemeToggle floating /> : null
}

export default function App() {
  return (
    <BrowserRouter>
      <InactivityLogout />
      <ForcePasswordChange />
      <HomeThemeToggle />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/change-password" element={<ChangePassword />} />

        <Route element={<ProtectedRoute allowedRole="patient"><DashboardLayout /></ProtectedRoute>}>
          <Route path="/patient-dashboard" element={<PatientDashboard />} />
          <Route path="/emergency-request" element={<EmergencyRequest />} />
          <Route path="/my-cases" element={<MyCases />} />
          <Route path="/health-profile" element={<HealthProfile />} />
          <Route path="/pay-now" element={<PayNow />} />
          <Route path="/patient/change-password" element={<ChangePassword embedded />} />
        </Route>

        <Route element={<ProtectedRoute allowedRole="hospital_staff"><DashboardLayout /></ProtectedRoute>}>
          <Route path="/staff-dashboard" element={<StaffDashboard view="dashboard" />} />
          <Route path="/staff/tracking" element={<StaffDashboard view="tracking" />} />
          <Route path="/staff/cases" element={<StaffDashboard view="cases" />} />
          <Route path="/staff/history" element={<StaffDashboard view="history" />} />
        </Route>

        <Route element={<ProtectedRoute allowedRole="hospital_admin"><DashboardLayout /></ProtectedRoute>}>
          <Route path="/hospital-admin-dashboard" element={<HospitalAdminDashboard />} />
          <Route path="/hospital-admin/settlements" element={<HospitalSettlements />} />
          <Route path="/hospital-admin/team" element={<HospitalAdminTeam />} />
          {/* ADDED THE DISPUTES ROUTE HERE */}
          <Route path="/hospital-admin/disputes" element={<AdminDisputes />} />
        </Route>

        <Route element={<ProtectedRoute allowedRole="driver"><DashboardLayout /></ProtectedRoute>}>
          <Route path="/driver-dashboard" element={<DriverDashboard view="dashboard" />} />
          <Route path="/driver/tracking" element={<DriverDashboard view="tracking" />} />
          <Route path="/driver/ambulance" element={<DriverDashboard view="ambulance" />} />
        </Route>

        <Route element={<ProtectedRoute allowedRole="super_admin"><DashboardLayout /></ProtectedRoute>}>
          <Route path="/admin-dashboard" element={<AdminDashboard />} />
          <Route path="/admin/hospitals" element={<HospitalManagement />} />
          <Route path="/admin/emergencies" element={<EmergencyMonitoring />} />
          <Route path="/admin/ambulances" element={<AmbulanceManagement />} />
          <Route path="/admin/staff" element={<StaffManagement />} />
          <Route path="/admin/patients" element={<PatientManagement />} />
          <Route path="/admin/payments" element={<PaymentManagement />} />
          <Route path="/admin/settlements" element={<SettlementManagement />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}