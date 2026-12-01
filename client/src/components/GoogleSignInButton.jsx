import { useEffect, useRef } from 'react'

let googleScriptPromise

function loadGoogleIdentityServices() {
  if (window.google?.accounts?.id) return Promise.resolve()
  if (!googleScriptPromise) {
    googleScriptPromise = new Promise((resolve, reject) => {
      let script = document.querySelector(
        'script[data-google-identity-services="true"]'
      )
      const shouldAppend = !script
      if (!script) {
        script = document.createElement('script')
        script.src = 'https://accounts.google.com/gsi/client'
        script.async = true
        script.defer = true
        script.dataset.googleIdentityServices = 'true'
      }

      script.addEventListener('load', resolve, { once: true })
      script.addEventListener(
        'error',
        () => reject(new Error('Google sign-in could not be loaded.')),
        { once: true }
      )
      if (shouldAppend) document.head.appendChild(script)
    })
  }
  return googleScriptPromise
}

export default function GoogleSignInButton({
  clientId,
  onCredential,
  onError,
  disabled = false
}) {
  const containerRef = useRef(null)
  const credentialHandlerRef = useRef(onCredential)
  const errorHandlerRef = useRef(onError)

  useEffect(() => {
    credentialHandlerRef.current = onCredential
    errorHandlerRef.current = onError
  }, [onCredential, onError])

  useEffect(() => {
    let active = true
    loadGoogleIdentityServices()
      .then(() => {
        if (!active || !containerRef.current) return
        containerRef.current.replaceChildren()
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: response => {
            if (response.credential) {
              credentialHandlerRef.current(response.credential)
            }
          }
        })
        window.google.accounts.id.renderButton(containerRef.current, {
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width: Math.min(containerRef.current.clientWidth || 360, 360)
        })
      })
      .catch(error => errorHandlerRef.current?.(error.message))

    return () => {
      active = false
    }
  }, [clientId])

  return (
    <div
      ref={containerRef}
      aria-label="Continue with Google"
      aria-disabled={disabled}
      style={{
        display: 'flex',
        justifyContent: 'center',
        opacity: disabled ? 0.55 : 1,
        pointerEvents: disabled ? 'none' : 'auto',
        minHeight: 44
      }}
    />
  )
}
