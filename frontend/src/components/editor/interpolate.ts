import type { VideoKeyframe } from '../../api/types'

/** CVAT-style linear interpolation between keyframes; enabled:false ends the track
 * until the next keyframe. Returns null when the track is not visible at `frame`. */
export function boxAtFrame(sequences: VideoKeyframe[], frame: number): VideoKeyframe | null {
  if (!sequences.length) return null
  const sorted = [...sequences].sort((a, b) => a.frame - b.frame)
  if (frame < sorted[0].frame) return null
  let left = sorted[0]
  let right: VideoKeyframe | null = null
  for (const kf of sorted) {
    if (kf.frame <= frame) left = kf
    else {
      right = kf
      break
    }
  }
  if (!left.enabled) return null
  if (left.frame === frame || !right) return { ...left, frame }
  const t = (frame - left.frame) / (right.frame - left.frame)
  const lerp = (a: number, b: number) => a + (b - a) * t
  return {
    frame,
    x: lerp(left.x, right.x),
    y: lerp(left.y, right.y),
    width: lerp(left.width, right.width),
    height: lerp(left.height, right.height),
    enabled: true,
  }
}

export function isKeyframe(sequences: VideoKeyframe[], frame: number): boolean {
  return sequences.some((k) => k.frame === frame)
}

/** Insert or replace a keyframe at `frame`. */
export function upsertKeyframe(sequences: VideoKeyframe[], kf: VideoKeyframe): VideoKeyframe[] {
  const rest = sequences.filter((k) => k.frame !== kf.frame)
  return [...rest, kf].sort((a, b) => a.frame - b.frame)
}
