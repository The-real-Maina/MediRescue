const isProduction = import.meta.env.PROD
const isLocalApi = (value) =>
  /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3})(:\d+)?(?=\/|$)/i.test(value)

const configuredApiUrl = [
  import.meta.env.VITE_API_URL,
  import.meta.env.VITE_API_ORIGIN,
]
  .filter((value) => typeof value === 'string')
  .map((value) => value.trim())
  .find((value) =>
    value &&
    (!isProduction ||
      (!isLocalApi(value) &&
        !value.startsWith('/') &&
        !/YOUR-BACKEND-NAME/i.test(value))),
  )

const defaultApiUrl = isProduction
  ? 'https://medirescue.onrender.com/api'
  : '/api'
const normalizedApiUrl = (configuredApiUrl || defaultApiUrl).replace(/\/+$/, '')

export const API_URL = /\/api$/i.test(normalizedApiUrl)
  ? normalizedApiUrl
  : `${normalizedApiUrl}/api`

export const API_ORIGIN = API_URL.replace(/\/api$/i, '')
