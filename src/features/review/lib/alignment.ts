import type { ActionAnchor, Alignment, ComparisonCell, Span, TakeSide } from '../../../shared/timeline'
import { FILM_DURATION } from '../../../shared/timeline'

/**
 * 第一步·锚点配对：求动作编号的最长公共子序列（LCS），保证配对的动作编号
 * 相同、且在两条录次中的相对顺序一致。是否真正可跨录次对照，还要经过
 * 第二步区间判定（见 buildAlignment / pushCells）。
 */
function pairedIndices(a: readonly ActionAnchor[], b: readonly ActionAnchor[]) {
  const rows = a.length
  const cols = b.length
  const lcs: number[][] = Array.from({ length: rows + 1 }, () => new Array<number>(cols + 1).fill(0))
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = cols - 1; j >= 0; j--) {
      lcs[i][j] = a[i].id === b[j].id
        ? lcs[i + 1][j + 1] + 1
        : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }
  const pairs: Array<{ ai: number; bi: number; id: string }> = []
  let i = 0
  let j = 0
  while (i < rows && j < cols) {
    if (a[i].id === b[j].id) {
      pairs.push({ ai: i, bi: j, id: a[i].id })
      i += 1
      j += 1
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      i += 1
    } else {
      j += 1
    }
  }
  return pairs
}

type Slice = { span: Span; anchors: ActionAnchor[] }

function sliceBetween(list: readonly ActionAnchor[], start: number | null, end: number | null): Slice {
  const left = start === null ? 0 : start + 1
  const right = end === null ? list.length : end
  return {
    span: {
      start: start === null ? 0 : list[start].time,
      end: end === null ? FILM_DURATION : list[end].time,
    },
    anchors: list.slice(left, right),
  }
}

/**
 * 构建两条录次的动作对照。相邻两个已配对锚点之间：
 * - 两侧都没有独占锚点 => paired（同一动作、相邻锚点适配，可跨录次对照）；
 * - 仅新版有独占锚点 => new（新版新增画面段，旧版轴上零宽占位）；
 * - 仅旧版有独占锚点 => gap（旧版有、新版缺配的空档，新版轴上零宽占位）；
 * - 两侧都有（动作顺序互换）=> 两侧各自成段，互不借位、不混合时码。
 */
export function buildAlignment(previous: readonly ActionAnchor[], current: readonly ActionAnchor[]): Alignment {
  const pairs = pairedIndices(previous, current)
  const anchorPairs = new Map<string, { a: number; b: number }>()
  for (const pair of pairs) {
    anchorPairs.set(pair.id, { a: previous[pair.ai].time, b: current[pair.bi].time })
  }

  const cells: ComparisonCell[] = []
  let prevA: number | null = null
  let prevB: number | null = null
  let prevId: string | undefined

  for (const pair of pairs) {
    const aSlice = sliceBetween(previous, prevA, pair.ai)
    const bSlice = sliceBetween(current, prevB, pair.bi)
    pushCells(cells, aSlice, bSlice, prevId, previous[pair.ai].id)
    prevA = pair.ai
    prevB = pair.bi
    prevId = previous[pair.ai].id
  }

  pushCells(cells, sliceBetween(previous, prevA, null), sliceBetween(current, prevB, null), prevId, undefined)

  return {
    cells: cells.sort((left, right) => left.b.start - right.b.start || left.a.start - right.a.start),
    anchorPairs,
  }
}

function pushCells(cells: ComparisonCell[], a: Slice, b: Slice, fromAnchor: string | undefined, toAnchor: string | undefined) {
  const aOnly = a.anchors
  const bOnly = b.anchors
  if (aOnly.length === 0 && bOnly.length === 0) {
    cells.push({ kind: 'paired', a: a.span, b: b.span, fromAnchor, toAnchor, aOnly: [], bOnly: [] })
    return
  }
  if (aOnly.length === 0) {
    cells.push({ kind: 'new', a: { start: a.span.start, end: a.span.start }, b: b.span, fromAnchor, toAnchor, aOnly: [], bOnly })
    return
  }
  if (bOnly.length === 0) {
    cells.push({ kind: 'gap', a: a.span, b: { start: b.span.start, end: b.span.start }, fromAnchor, toAnchor, aOnly, bOnly: [] })
    return
  }
  // 顺序互换：两侧都有独占锚点，各自的画面各自成段，零宽占位贴近界定锚点。
  cells.push({ kind: 'new', a: { start: a.span.start, end: a.span.start }, b: b.span, fromAnchor, toAnchor, aOnly: [], bOnly })
  cells.push({ kind: 'gap', a: a.span, b: { start: b.span.start, end: b.span.start }, fromAnchor, toAnchor, aOnly, bOnly: [] })
}

export function cellAt(alignment: Alignment, side: TakeSide, time: number): ComparisonCell {
  const covering = alignment.cells.filter((cell) => {
    const span = cell[side]
    return span.start <= time && time <= span.end
  })
  if (covering.length) {
    // 边界点同时落在相邻单元上时优先归 paired，保证锚点本身始终可对照。
    return covering.find((cell) => cell.kind === 'paired') ?? covering[0]
  }
  return alignment.cells.reduce((nearest, cell) =>
    Math.abs(cell[side].start - time) < Math.abs(nearest[side].start - time) ? cell : nearest)
}

/**
 * 跨录次时码换算。只在 paired 单元内做线性映射，两侧各自沿真实时轴；
 * new / gap 单元没有另一侧画面，返回 null（UI 显示缺配，不借用对侧时码或声音）。
 */
export function mapAcross(alignment: Alignment, side: TakeSide, time: number): number | null {
  const cell = cellAt(alignment, side, time)
  if (cell.kind !== 'paired') return null
  const from = cell[side]
  const to = side === 'b' ? cell.a : cell.b
  if (from.end === from.start) return to.start
  const ratio = (time - from.start) / (from.end - from.start)
  return to.start + Math.min(1, Math.max(0, ratio)) * (to.end - to.start)
}
