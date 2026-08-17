/** Line icons, drawn inline rather than pulled from a package — the repo keeps its
    dependency list short and these are the only glyphs the UI needs. */

type P = { className?: string }

const S = ({ className = 'h-4 w-4', children }: P & { children: React.ReactNode }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.75}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {children}
  </svg>
)

export const HomeIcon = (p: P) => (
  <S {...p}>
    <path d="M3 10.5 12 3l9 7.5" />
    <path d="M5 9.5V21h14V9.5" />
  </S>
)

export const DataIcon = (p: P) => (
  <S {...p}>
    <ellipse cx="12" cy="5.5" rx="8" ry="3" />
    <path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13" />
    <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
  </S>
)

export const AnnotateIcon = (p: P) => (
  <S {...p}>
    <path d="M4 20h4l10-10a2.8 2.8 0 1 0-4-4L4 16v4Z" />
    <path d="M13.5 6.5 17.5 10.5" />
  </S>
)

export const ReviewIcon = (p: P) => (
  <S {...p}>
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <path d="m8 12.5 2.5 2.5L16 9.5" />
  </S>
)

export const TeamIcon = (p: P) => (
  <S {...p}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
    <path d="M16.5 5.3a3.2 3.2 0 0 1 0 5.4M18 14.8c2 .7 3.5 2.6 3.5 5.2" />
  </S>
)

export const ExportIcon = (p: P) => (
  <S {...p}>
    <path d="M12 3v12" />
    <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
    <path d="M4 20h16" />
  </S>
)

export const ChecklistIcon = (p: P) => (
  <S {...p}>
    <path d="m3 6.5 2 2 3.5-3.5" />
    <path d="m3 16.5 2 2 3.5-3.5" />
    <path d="M12 7h9M12 17h9" />
  </S>
)

export const ImageIcon = (p: P) => (
  <S {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <circle cx="8.5" cy="9.5" r="1.6" />
    <path d="m4 17 4.5-4.5 3.5 3.5 3-3L20 17" />
  </S>
)

export const VideoIcon = (p: P) => (
  <S {...p}>
    <rect x="2.5" y="6" width="13" height="12" rx="2.5" />
    <path d="m15.5 11 6-3.2v8.4l-6-3.2Z" />
  </S>
)

export const TextIcon = (p: P) => (
  <S {...p}>
    <path d="M6 3h8l4.5 4.5V21H6Z" />
    <path d="M14 3v5h4.5" />
    <path d="M9 13h6M9 17h4" />
  </S>
)

export const AudioIcon = (p: P) => (
  <S {...p}>
    <path d="M3 11v2M7 8v8M11 5v14M15 9v6M19 11.5v1" />
  </S>
)

export const SourceIcon = (p: P) => (
  <S {...p}>
    <path d="m12 3 8 4.2v9.6L12 21l-8-4.2V7.2Z" />
    <path d="m4 7.2 8 4.3 8-4.3M12 11.5V21" />
  </S>
)

export const UserIcon = (p: P) => (
  <S {...p}>
    <circle cx="12" cy="8" r="3.5" />
    <path d="M4.5 20c0-3.6 3.4-6 7.5-6s7.5 2.4 7.5 6" />
  </S>
)

export const ArrowRightIcon = (p: P) => (
  <S {...p}>
    <path d="M4 12h15" />
    <path d="m13.5 6.5 6 5.5-6 5.5" />
  </S>
)

export const SearchIcon = (p: P) => (
  <S {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5" />
  </S>
)

export const CheckIcon = (p: P) => (
  <S {...p}>
    <path d="m5 12.5 4.5 4.5L19 7" />
  </S>
)

export const CloseIcon = (p: P) => (
  <S {...p}>
    <path d="m6 6 12 12M18 6 6 18" />
  </S>
)

export const InboxIcon = (p: P) => (
  <S {...p}>
    <path d="M3 13.5 5.5 5h13L21 13.5V19H3Z" />
    <path d="M3 13.5h5l1 2.5h6l1-2.5h5" />
  </S>
)

export const SparkIcon = (p: P) => (
  <S {...p}>
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />
  </S>
)

export const BackIcon = (p: P) => (
  <S {...p}>
    <path d="m14 6-6 6 6 6" />
  </S>
)

export const ListIcon = (p: P) => (
  <S {...p}>
    <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />
  </S>
)

export const GridIcon = (p: P) => (
  <S {...p}>
    <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
  </S>
)

export const CloudIcon = (p: P) => (
  <S {...p}>
    <path d="M7 18h10a4 4 0 0 0 .6-7.95 6 6 0 0 0-11.5 1.4A3.5 3.5 0 0 0 7 18Z" />
  </S>
)

export const UploadIcon = (p: P) => (
  <S {...p}>
    <path d="M12 16V4" />
    <path d="m7.5 8.5 4.5-4.5 4.5 4.5" />
    <path d="M4 20h16" />
  </S>
)

export const SettingsIcon = (p: P) => (
  <S {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2.5v3M12 18.5v3M21.5 12h-3M5.5 12h-3M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1M18.7 18.7l-2.1-2.1M7.4 7.4 5.3 5.3" />
  </S>
)

export const PlusIcon = (p: P) => (
  <S {...p}>
    <path d="M12 5v14M5 12h14" />
  </S>
)

export const MODALITY_ICON: Record<string, (p: P) => JSX.Element> = {
  image: ImageIcon,
  video: VideoIcon,
  text: TextIcon,
  audio: AudioIcon,
}
