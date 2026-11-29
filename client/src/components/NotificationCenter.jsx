import { useEffect, useState } from 'react'
import { FaBell, FaCheckDouble } from 'react-icons/fa'
import { API_URL } from '../config'

export default function NotificationCenter() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState([])
  const [permissionAsked, setPermissionAsked] = useState(false)

  const token = localStorage.getItem('medirescue_token')

  const load = async () => {
    if (!token) return
    const response = await fetch(`${API_URL}/notifications`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!response.ok) return
    const nextItems = await response.json()

    if ('Notification' in window && Notification.permission === 'granted') {
      const knownIds = new Set(
        JSON.parse(localStorage.getItem('medirescue_seen_notifications') || '[]'),
      )
      const newItems = nextItems.filter((item) => !item.is_read && !knownIds.has(item.id))
      newItems.forEach((item) => {
        new Notification(item.title, {
          body: item.body,
          icon: '/pwa-192x192.png',
          tag: `medirescue-${item.id}`,
        })
        knownIds.add(item.id)
      })
      localStorage.setItem(
        'medirescue_seen_notifications',
        JSON.stringify([...knownIds].slice(-200)),
      )
    }

    setItems(nextItems)
  }

  useEffect(() => {
    load()
    const interval = window.setInterval(load, 20000)
    return () => window.clearInterval(interval)
  }, [token])

  const requestPermission = async () => {
    if (!('Notification' in window) || permissionAsked) return
    setPermissionAsked(true)
    await Notification.requestPermission()
  }

  const openItem = async (item) => {
    await fetch(`${API_URL}/notifications/${item.id}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
    })
    setItems((current) =>
      current.map((entry) =>
        entry.id === item.id ? { ...entry, is_read: true } : entry,
      ),
    )
  }

  const markAllRead = async () => {
    await fetch(`${API_URL}/notifications/read-all`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
    })
    setItems((current) =>
      current.map((item) => ({ ...item, is_read: true })),
    )
  }

  const unread = items.filter((item) => !item.is_read).length

  return (
    <div style={{ position: 'fixed', top: 18, right: 86, zIndex: 1001 }}>
      <button
        type="button"
        aria-label={`${unread} unread notifications`}
        onClick={() => setOpen((value) => !value)}
        onMouseEnter={requestPermission}
        style={{
          width: 44,
          height: 44,
          borderRadius: '50%',
          border: '1px solid var(--border)',
          background: 'var(--surface)',
          color: 'var(--text)',
          cursor: 'pointer',
          position: 'relative',
        }}
      >
        <FaBell />
        {unread > 0 && (
          <span style={{
            position: 'absolute',
            right: -4,
            top: -4,
            minWidth: 18,
            height: 18,
            borderRadius: 9,
            background: '#dc2626',
            color: '#fff',
            fontSize: 10,
            fontWeight: 800,
            display: 'grid',
            placeItems: 'center',
            padding: '0 4px',
          }}>{unread > 99 ? '99+' : unread}</span>
        )}
      </button>

      {open && (
        <div style={{
          position: 'absolute',
          right: 0,
          top: 52,
          width: 340,
          maxHeight: 480,
          overflowY: 'auto',
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          boxShadow: '0 16px 40px rgba(0,0,0,.25)',
        }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 14px',
            borderBottom: '1px solid var(--border)',
          }}>
            <strong>Notifications</strong>
            <button
              type="button"
              onClick={markAllRead}
              title="Mark all read"
              style={{ border: 0, background: 'transparent', color: '#2563eb', cursor: 'pointer' }}
            >
              <FaCheckDouble /> Mark all read
            </button>
          </div>
          {items.length === 0 ? (
            <div style={{ padding: 20, color: 'var(--muted)' }}>No notifications yet.</div>
          ) : items.map((item) => (
            <button
              type="button"
              key={item.id}
              onClick={() => openItem(item)}
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                border: 0,
                borderBottom: '1px solid var(--border)',
                background: item.is_read ? 'transparent' : 'var(--surface-hover)',
                color: 'var(--text)',
                padding: 14,
                cursor: 'pointer',
              }}
            >
              <strong style={{ display: 'block', marginBottom: 5 }}>{item.title}</strong>
              <span style={{ fontSize: 13, color: 'var(--muted)' }}>{item.body}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
