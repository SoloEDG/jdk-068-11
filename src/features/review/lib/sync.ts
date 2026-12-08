import { FILM_DURATION, frameTime, toolLabels, type Cue, type Sound } from '../../../shared/timeline'

export type SyncEntry = {
  cue: Cue
  offset: number | null
  /** 参与平均偏差计算的原片动作帧（动作锚点所在帧）。 */
  cueFrame: string
  /** 录次中实际声音所在的帧；缺音时为 null。 */
  soundFrame: string | null
  /** 该点是否计入平均偏差（仅成功配对、且落在容差内的点计入）。 */
  scored: boolean
}

export function syncReport(cues: readonly Cue[], sounds: readonly Sound[]) {
  const used = new Set<number>()
  const entries: SyncEntry[] = cues.map((cue) => {
    const closest = sounds
      .filter((sound) => sound.tool === cue.tool && sound.from === undefined && !used.has(sound.id))
      .map((sound) => ({ sound, offset: sound.time - cue.time }))
      .sort((left, right) => Math.abs(left.offset) - Math.abs(right.offset))[0]
    const matched = closest && Math.abs(closest.offset) <= 0.42
    if (matched) used.add(closest.sound.id)
    return {
      cue,
      offset: matched ? closest.offset : null,
      cueFrame: frameTime(cue.time),
      soundFrame: matched ? frameTime(closest.sound.time) : null,
      scored: Boolean(matched),
    }
  })
  const timed = entries.flatMap((entry) => entry.offset === null ? [] : [Math.abs(entry.offset)])
  return {
    entries,
    scored: timed.length,
    mean: timed.length > 0 ? Math.round(timed.reduce((sum, offset) => sum + offset, 0) * 1000 / timed.length) : null,
  }
}

export function describeSound(sound: Sound) {
  const surface = { wood: '木板', metal: '金属', stone: '石板' }[sound.surface]
  return toolLabels[sound.tool] + ' · ' + (sound.tool === 'step' ? surface + ' · ' : '') +
    sound.time.toFixed(2) + ' 秒 · 力度 ' + Math.round(sound.power * 100) + '%'
}

export function playheadRatio(time: number) {
  return Math.min(1, Math.max(0, time / FILM_DURATION))
}
