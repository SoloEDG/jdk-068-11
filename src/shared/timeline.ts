export const FILM_DURATION = 12
export const FILM_FPS = 24

export type Span = { start: number; end: number }
export type Tool = 'step' | 'cloth' | 'drop'
export type Surface = 'stone' | 'wood' | 'metal'
export type Sound = {
  id: number
  tool: Tool
  time: number
  power: number
  surface: Surface
  from?: number
  end?: number
}
export type Cue = { label: string; tool: Tool; time: number }

/** 动作锚点的角色：片头 / 片尾 / 中间接触点（脚步、衣料、纸包离手或回抓）。 */
export type AnchorKind = 'head' | 'tail' | 'contact'
export type ActionAnchor = {
  /** 跨录次稳定的动作语义编号，同一动作在两条录次中共享同一编号。 */
  id: string
  kind: AnchorKind
  label: string
  /** 该动作在本录次真实时轴上的发生时间（秒）。 */
  time: number
}

export type Take = {
  number: number
  sounds: Sound[]
  /** 本录次画面版本的动作锚点，按时间升序排列。 */
  anchors: ActionAnchor[]
  /** 画面版本标识，驱动画稿与导出时轴。 */
  picture: 'classic' | 'retake'
}

/**
 * 对照单元：两条录次时轴上由相邻动作锚点切出的最小可对照区间。
 * - paired：两侧都是同一动作，且前后相邻锚点一致，可跨录次对照；
 * - new：仅新版（B）有画面，旧版（A）此时段无对应画面；
 * - gap：仅旧版（A）有画面，新版（B）此时段无对应画面。
 */
export type ComparisonCellKind = 'paired' | 'new' | 'gap'
export type ComparisonCell = {
  kind: ComparisonCellKind
  /** 在新版（B）真实时轴上的区间；仅 A 有的空档在 B 轴上为零宽占位。 */
  b: Span
  /** 在旧版（A）真实时轴上的区间；仅 B 有的新段在 A 轴上为零宽占位。 */
  a: Span
  /** 区间两侧界定锚点的语义编号（片头侧 / 片尾侧）。 */
  fromAnchor?: string
  toAnchor?: string
  /** 区间内仅属于某一侧的锚点（新段或空档的动作内容）。 */
  bOnly: ActionAnchor[]
  aOnly: ActionAnchor[]
}

export type Alignment = {
  /** 以新版（B）真实时轴排序的全部对照单元。 */
  cells: ComparisonCell[]
  /** 已配对锚点：编号 -> 两侧真实时轴时间。 */
  anchorPairs: ReadonlyMap<string, { a: number; b: number }>
}

export type TakeSide = 'a' | 'b'

export const toolLabels: Record<Tool, string> = {
  step: '脚步',
  cloth: '衣料',
  drop: '落物',
}

export function frameTime(seconds: number) {
  const frames = Math.max(0, Math.round(seconds * FILM_FPS))
  const wholeSeconds = Math.floor(frames / FILM_FPS)
  return [0, wholeSeconds, frames % FILM_FPS].map((value) => String(value).padStart(2, '0')).join(':')
}
