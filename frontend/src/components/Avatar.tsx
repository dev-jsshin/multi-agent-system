import { cn } from '@/lib/cn'

interface AvatarProps {
  name: string
  role: 'user' | 'agent'
  size?: 'xs' | 'sm' | 'md' | 'lg'
}

/**
 * Hash-driven palette for agent avatars — sky-leaning cool tones.
 *
 * The first slot (sky) matches the brand so the most-recently-seeded
 * agent in the registry tends to align with the active chrome.
 */
const agentPalette = [
  { bg: '#E0F2FE', fg: '#0369A1' }, // sky (matches brand)
  { bg: '#CFFAFE', fg: '#155E75' }, // cyan
  { bg: '#CCFBF1', fg: '#115E59' }, // teal
  { bg: '#DBEAFE', fg: '#1E40AF' }, // blue
  { bg: '#E0E7FF', fg: '#4338CA' }, // indigo
  { bg: '#D1FAE5', fg: '#065F46' }, // emerald
  { bg: '#FCE7F3', fg: '#9D174D' }, // pink
] as const

function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) & 0x7fffffff
  }
  return h
}

function initialsOf(name: string): string {
  const cleaned = name.replace(/[_\-\s]+/g, ' ').trim()
  if (!cleaned) return '·'
  const parts = cleaned.split(' ')
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase()
  }
  return (parts[0]![0]! + parts[1]![0]!).toUpperCase()
}

export function Avatar({ name, role, size = 'md' }: AvatarProps) {
  const dim =
    size === 'xs'
      ? 'h-6 w-6 text-[9.5px]'
      : size === 'sm'
        ? 'h-7 w-7 text-[10.5px]'
        : size === 'lg'
          ? 'h-12 w-12 text-[15px] rounded-lg'
          : 'h-9 w-9 text-[12px]'

  if (role === 'user') {
    return (
      <div
        className={cn(
          'grid place-items-center rounded-md font-bold tracking-tight',
          'bg-[var(--color-ink)] text-[var(--color-canvas)]',
          'flex-shrink-0',
          dim,
        )}
      >
        {initialsOf(name)}
      </div>
    )
  }

  const palette = agentPalette[hash(name) % agentPalette.length]!
  return (
    <div
      className={cn(
        'grid place-items-center rounded-md font-bold tracking-tight',
        'flex-shrink-0',
        dim,
      )}
      style={{ background: palette.bg, color: palette.fg }}
    >
      {initialsOf(name)}
    </div>
  )
}
