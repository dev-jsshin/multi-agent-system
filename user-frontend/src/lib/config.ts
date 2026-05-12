/**
 * 런타임 URL 설정 — 모든 fetch / 외부 링크는 여기를 거친다.
 *
 * 디폴트: same-origin + Vite proxy 환경.
 * - API: `/api/*` → Vite proxy 가 prefix 제거 후 백엔드 (:8000) 로.
 * - 관리자 콘솔: dev 는 :5175, prod 는 동일 호스트의 `/admin/` 마운트.
 *
 * Override (둘 다 build-time 환경변수):
 *   VITE_API_BASE   — 백엔드가 다른 origin 일 때.
 *   VITE_ADMIN_URL  — 관리자 콘솔이 별 도메인일 때.
 */

export const API_BASE: string =
  (import.meta.env.VITE_API_BASE as string | undefined) || '/api'

function defaultAdminUrl(): string {
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:5175/`
  }
  return '/admin/'
}

export const ADMIN_URL: string =
  (import.meta.env.VITE_ADMIN_URL as string | undefined) || defaultAdminUrl()

/** 시스템 표시명. 로그인 / 사이드바 / 페이지 타이틀 등에서 공통 사용. */
export const APP_NAME = '멀티에이전트 시스템'

/** 사이드바 하단에 표시되는 빌드 버전. package.json 의 version 을 따라가도록
 *  Vite 가 빌드 시 주입 — 실패 시 'dev' 로 fallback. */
export const APP_VERSION: string =
  (import.meta.env.VITE_APP_VERSION as string | undefined) || 'dev'
