export const API_BASE: string =
  (import.meta.env.VITE_API_BASE as string | undefined) || '/api'

function defaultUserUrl(): string {
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:5173/`
  }
  return '/'
}

export const USER_URL: string =
  (import.meta.env.VITE_USER_URL as string | undefined) || defaultUserUrl()

export const APP_NAME = '멀티에이전트 시스템'

export const APP_VERSION: string =
  (import.meta.env.VITE_APP_VERSION as string | undefined) || 'dev'
