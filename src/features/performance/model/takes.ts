import { type ActionAnchor, type Sound, type Span, type Take } from '../../../shared/timeline'
import { clip, surfaceAt } from '../../footage'
import { soundBounds } from '../../props'

/** 跨录次稳定的动作语义编号：片头、片尾与十三个接触锚点。 */
const headId = 'scene-head'
const tailId = 'scene-tail'
const sharedIds = clip.cues.map((_, index) => 'contact-' + (index + 1))
/** 新版独占：纸包先落地、再回抓的两个新动作。 */
const newDropId = 'retake-drop-return'
const newGrabId = 'retake-grab-back'

function anchorsFor(picture: Take['picture']): ActionAnchor[] {
  const shared = clip.cues.map((cue, index) => ({
    id: sharedIds[index],
    kind: 'contact' as const,
    label: cue.label,
    time: cue.time,
  }))
  const head = { id: headId, kind: 'head' as const, label: '片头入画', time: 0 }
  const tail = { id: tailId, kind: 'tail' as const, label: '片尾收束', time: clip.duration }
  if (picture === 'classic') return [head, ...shared, tail]
  const dropIndex = shared.findIndex((anchor) => anchor.id === sharedIds[8])
  const added: ActionAnchor[] = [
    { id: newDropId, kind: 'contact', label: '纸包放下·落地', time: 8.08 },
    { id: newGrabId, kind: 'contact', label: '回抓纸包·入手', time: 8.38 },
  ]
  return [head, ...shared.slice(0, dropIndex + 1), ...added, ...shared.slice(dropIndex + 1), tail]
}

const classicOffsets = [0.035, -0.052, 0.083, 0.13, 0.07, 0.1, -0.129, 0.057, 0.19, 0.07, -0.081, 0.12, 0.034]

function soundsForClassic(): Sound[] {
  return clip.cues.map((cue, index) => ({
    id: index + 1,
    tool: cue.tool,
    time: cue.time + classicOffsets[index],
    power: [0.68, 0.62, 0.9][index % 3],
    surface: surfaceAt(cue.time + classicOffsets[index]).name,
  }))
}

/**
 * 新版录次：纸包先放下（新增一次落地）、再抓回（新增一次衣料摩擦），
 * 随后才是原有的金属台脚步。两个新动作只存在于新版，旧版没有可借用的声音。
 */
function soundsForRetake(): Sound[] {
  const shared = clip.cues.map((cue, index) => ({
    id: index + 1,
    tool: cue.tool,
    time: cue.time + classicOffsets[index] * 0.6,
    power: [0.72, 0.66, 0.88][index % 3],
    surface: surfaceAt(cue.time).name,
  }))
  const inserted: Sound[] = [
    { id: 90, tool: 'drop', time: 8.08, power: 0.82, surface: surfaceAt(8.08).name },
    { id: 91, tool: 'cloth', time: 8.38, power: 0.74, surface: surfaceAt(8.38).name },
  ]
  const dropIndex = 8
  return [...shared.slice(0, dropIndex + 1), ...inserted, ...shared.slice(dropIndex + 1)]
    .sort((left, right) => left.time - right.time)
}

export const classicTake: Take = {
  number: 1,
  picture: 'classic',
  anchors: anchorsFor('classic'),
  sounds: soundsForClassic(),
}

export const retakeTake: Take = {
  number: 2,
  picture: 'retake',
  anchors: anchorsFor('retake'),
  sounds: soundsForRetake(),
}

export type TakePair = { previous: Take | null; current: Take }

export const initialPair: TakePair = { previous: classicTake, current: retakeTake }

export function commitPunch(previous: readonly Sound[], recorded: readonly Sound[], span: Span): Sound[] {
  const surrounding = previous.flatMap((sound) => {
    const { start, end } = soundBounds(sound)
    if (end <= span.start || start >= span.end) return [sound]
    const kept: Sound[] = []
    if (start < span.start) kept.push({ ...sound, end: span.start })
    if (end > span.end) kept.push({ ...sound, from: span.end })
    return kept
  })
  return [...surrounding, ...recorded.map((sound) => ({ ...sound, end: span.end }))]
    .sort((left, right) => (left.from ?? left.time) - (right.from ?? right.time))
}
