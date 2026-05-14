import { useEffect, useMemo, useState } from 'react'
import { Download, Check } from 'lucide-react'
import {
  fetchRunnerManifest,
  runnerDownloadUrl,
  type RpaRunnerBuild,
  type RpaRunnerManifest,
} from '@/api/rpa'
import { cn } from '@/lib/cn'
import { TYPE } from './section-controls'

/* ─────────────────────────────────────────────────────────────
   로컬 러너 다운로드 카드 — /rpa 라이브러리 상단에 위치.
   두 OS (macOS / Windows) 를 항상 동시 노출. 사용자 UA 로 추정된 OS 는
   "추천" 배지 + 강조 배경. 빌드 산출물 없는 OS 는 disabled + "준비 중".
   ───────────────────────────────────────────────────────────── */

type OsKey = 'macos-arm64' | 'macos-x86_64' | 'windows-x86_64'

interface PlatformDef {
  key: OsKey
  name: string
  arch: string
  Icon: React.FC<{ className?: string }>
}

const PLATFORMS: PlatformDef[] = [
  { key: 'macos-arm64', name: 'macOS', arch: 'Apple Silicon', Icon: AppleGlyph },
  { key: 'macos-x86_64', name: 'macOS', arch: 'Intel', Icon: AppleGlyph },
  { key: 'windows-x86_64', name: 'Windows', arch: 'x64', Icon: WindowsGlyph },
]

function detectOsKey(): OsKey | null {
  if (typeof navigator === 'undefined') return null
  const ua = navigator.userAgent
  const platform = navigator.platform ?? ''
  if (/Win64|Win32|Windows/.test(ua + platform)) return 'windows-x86_64'
  if (/Mac|iPhone|iPad/.test(ua)) return 'macos-arm64'
  return null
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function RunnerDownloadCard() {
  const [manifest, setManifest] = useState<RpaRunnerManifest | null>(null)
  const detected = useMemo(detectOsKey, [])

  useEffect(() => {
    const ctrl = new AbortController()
    fetchRunnerManifest(ctrl.signal)
      .then(setManifest)
      .catch(() => setManifest({ builds: {}, version: null }))
    return () => ctrl.abort()
  }, [])

  // intel-only 빌드가 있고 Apple Silicon 빌드는 없는 경우 등 평탄화 — 사용자 OS 카테고리
  // (mac/windows) 와 매칭되는 첫 빌드를 "현재 OS 매칭" 으로 표시.
  const detectedFamily = detected?.startsWith('macos')
    ? 'macos'
    : detected?.startsWith('windows')
      ? 'windows'
      : null

  return (
    <section
      className={cn(
        'relative mt-6 overflow-hidden rounded-xl border border-[var(--color-line)]',
        'bg-gradient-to-br from-[var(--color-surface)] to-[var(--color-brand-soft)]/40',
        'shadow-card',
      )}
    >
      <div className="flex items-stretch gap-0">
        <div className="flex-1 px-6 py-5">
          <div className="flex items-baseline gap-2.5">
            <h2 className="break-keep text-[14px] font-bold tracking-tight text-[var(--color-ink)]">
              로컬 러너
            </h2>
            {manifest?.version && (
              <span className={cn('font-mono', TYPE.metaValue)}>
                v{manifest.version}
              </span>
            )}
          </div>
          <p
            className={cn(
              'break-keep mt-1 max-w-md',
              'text-[12.5px] leading-[1.55] text-[var(--color-ink-soft)]',
            )}
          >
            저장된 자동화를 본인 PC 의 Chrome 으로 재생. 1회 설치 후엔 매번
            웹 → 스크립트 다운로드 → 더블클릭만 하면 됩니다.
          </p>
        </div>

        <ul className="flex items-stretch border-l border-[var(--color-line)]/60">
          {PLATFORMS.filter(
            (p) =>
              // 한 OS 패밀리 내 여러 arch 가 있으면 detected 와 manifest 존재
              // 여부 봐서 표시. 단순화: arm64/x86_64 둘 다 manifest 에 있는 케이스
              // 만 둘 다 표시, 한쪽만 있으면 그것만.
              p.key === 'windows-x86_64' ||
              (p.key === 'macos-arm64' &&
                (manifest?.builds['macos-arm64'] ||
                  !manifest?.builds['macos-x86_64'])) ||
              (p.key === 'macos-x86_64' && manifest?.builds['macos-x86_64']),
          ).map((p) => {
            const build = manifest?.builds[p.key]
            const isRecommended = detectedFamily
              ? p.key.startsWith(detectedFamily)
              : false
            return (
              <PlatformTile
                key={p.key}
                platform={p}
                build={build}
                recommended={isRecommended}
                loading={manifest === null}
              />
            )
          })}
        </ul>
      </div>
    </section>
  )
}

function PlatformTile({
  platform,
  build,
  recommended,
  loading,
}: {
  platform: PlatformDef
  build?: RpaRunnerBuild
  recommended: boolean
  loading: boolean
}) {
  const available = !!build
  const Icon = platform.Icon

  const Content = (
    <>
      {recommended && available && (
        <span
          className={cn(
            'absolute right-2 top-2 inline-flex items-center gap-0.5 rounded-full',
            'bg-[var(--color-brand)] px-1.5 py-px',
            'font-mono text-[9px] font-bold uppercase tracking-wider text-white',
          )}
        >
          <Check className="h-2 w-2 stroke-[3]" />
          현재 OS
        </span>
      )}
      <Icon
        className={cn(
          'h-7 w-7 stroke-[1.4]',
          available
            ? recommended
              ? 'text-[var(--color-brand-deep)]'
              : 'text-[var(--color-ink-soft)]'
            : 'text-[var(--color-ink-ghost)]',
        )}
      />
      <div className="flex flex-col items-center gap-0.5">
        <span
          className={cn(
            'break-keep text-[12.5px] font-bold leading-tight',
            available ? 'text-[var(--color-ink)]' : 'text-[var(--color-ink-faint)]',
          )}
        >
          {platform.name}
        </span>
        <span className={cn(TYPE.caption, 'leading-tight')}>{platform.arch}</span>
      </div>
      {available ? (
        <div className="flex items-center gap-1">
          <Download
            className={cn(
              'h-3 w-3 stroke-[2]',
              recommended
                ? 'text-[var(--color-brand)]'
                : 'text-[var(--color-ink-faint)]',
            )}
          />
          <span
            className={cn(
              'font-mono text-[10.5px] font-semibold',
              recommended
                ? 'text-[var(--color-brand-deep)]'
                : 'text-[var(--color-ink-soft)]',
            )}
          >
            {formatSize(build!.size)}
          </span>
        </div>
      ) : (
        <span
          className={cn(
            'rounded bg-[var(--color-mute)] px-1.5 py-0.5',
            'font-mono text-[9.5px] font-bold uppercase tracking-wider',
            'text-[var(--color-ink-faint)]',
          )}
        >
          {loading ? '확인 중' : '준비 중'}
        </span>
      )}
    </>
  )

  const baseClasses = cn(
    'group/tile relative flex w-[160px] flex-col items-center justify-center gap-2',
    'border-l border-[var(--color-line)]/60 px-4 py-5 transition-colors',
    'first:border-l-0',
  )

  if (!available) {
    return (
      <li
        className={cn(
          baseClasses,
          'cursor-not-allowed bg-[var(--color-mute)]/30 opacity-60',
        )}
      >
        {Content}
      </li>
    )
  }

  return (
    <li className={cn(baseClasses, 'cursor-pointer hover:bg-white/60')}>
      <a
        href={runnerDownloadUrl(platform.key)}
        download
        className="absolute inset-0"
        aria-label={`${platform.name} (${platform.arch}) 러너 다운로드`}
      />
      {Content}
    </li>
  )
}

/* ───────── OS 글리프 — Apple/Windows 트레이드마크 회피용 미니멀 SVG. ───────── */

function AppleGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="none"
      className={className}
      aria-hidden="true"
    >
      <path d="M17.05 12.04c-.02-2.43 1.99-3.6 2.08-3.65-1.13-1.66-2.9-1.88-3.53-1.91-1.5-.15-2.93.88-3.69.88-.78 0-1.94-.86-3.19-.84-1.64.02-3.15.95-4 2.42-1.71 2.97-.44 7.36 1.22 9.77.82 1.18 1.79 2.51 3.07 2.46 1.24-.05 1.71-.8 3.21-.8s1.92.8 3.22.77c1.33-.02 2.17-1.2 2.98-2.39.94-1.37 1.32-2.7 1.34-2.77-.03-.01-2.57-.98-2.6-3.9zM14.7 5.39c.69-.84 1.16-2 1.03-3.16-1 .04-2.21.66-2.92 1.5-.64.74-1.2 1.92-1.05 3.06 1.12.09 2.25-.57 2.94-1.4z" />
    </svg>
  )
}

function WindowsGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="none"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 5.5L10.5 4.5V11.5H3V5.5zM11.5 4.4L21 3V11.5H11.5V4.4zM3 12.5H10.5V19.5L3 18.5V12.5zM11.5 12.5H21V21L11.5 19.6V12.5z" />
    </svg>
  )
}
