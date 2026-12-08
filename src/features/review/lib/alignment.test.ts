import { describe, expect, it } from 'vitest'
import type { ActionAnchor } from '../../../shared/timeline'
import { buildAlignment, cellAt, mapAcross } from './alignment'

function anchor(id: string, time: number, kind: ActionAnchor['kind'] = 'contact'): ActionAnchor {
  return { id, kind, label: id, time }
}

/**
 * 检验用对照：两段时长严格相等（均为 0 → 12 秒），
 * 但中间两个动作锚点 p、q 的顺序在两条录次中互换。
 *   A: head, p(2), q(4), tail(12)
 *   B: head, q(2), p(4), tail(12)
 */
function swappedFixture() {
  const a: ActionAnchor[] = [
    anchor('head', 0, 'head'),
    anchor('p', 2),
    anchor('q', 4),
    anchor('tail', 12, 'tail'),
  ]
  const b: ActionAnchor[] = [
    anchor('head', 0, 'head'),
    anchor('q', 2),
    anchor('p', 4),
    anchor('tail', 12, 'tail'),
  ]
  return { a, b }
}

describe('buildAlignment · 锚点顺序互换', () => {
  it('错位的 p、q 不会形成可跨录次对照区间，只能各自成段', () => {
    const { a, b } = swappedFixture()
    const cells = buildAlignment(a, b).cells
    const paired = cells.filter((cell) => cell.kind === 'paired' && cell.b.end > cell.b.start)
    // 除片头片尾的零宽锚点外，互换中段不存在任何有宽度的 paired 区间。
    expect(paired).toHaveLength(0)
  })

  it('错位段被切成新版独有段与缺配空档，而不是合成可对照区间', () => {
    const { a, b } = swappedFixture()
    const alignment = buildAlignment(a, b)
    const cells = alignment.cells
    const middle = cells.filter((cell) => cell.kind !== 'paired')
    expect(middle.length).toBeGreaterThan(0)
    const fresh = middle.find((cell) => cell.kind === 'new')
    const gap = middle.find((cell) => cell.kind === 'gap')
    expect(fresh).toBeDefined()
    expect(gap).toBeDefined()
    // 被挤到不同位次的 p 锚点必然出现在某一侧的独占列表里。
    const exclusiveIds = new Set([
      ...fresh!.bOnly.map((item) => item.id),
      ...gap!.aOnly.map((item) => item.id),
    ])
    expect(exclusiveIds.has('p')).toBe(true)
    // 独有段在对侧时轴上必须是零宽占位，绝不占用对侧时间。
    expect(fresh!.a.start).toBe(fresh!.a.end)
    expect(gap!.b.start).toBe(gap!.b.end)
    // 关键行为：互换后的 p、q 两个时刻（2 秒、4 秒）都不能跨录次映射。
    expect(mapAcross(alignment, 'b', 2)).toBeNull()
    expect(mapAcross(alignment, 'b', 4)).toBeNull()
    expect(mapAcross(alignment, 'a', 2)).toBeNull()
    expect(mapAcross(alignment, 'a', 4)).toBeNull()
  })

  it('顺序一致的片头、片尾锚点仍在配对表中，且锚点本身可跨录次映射', () => {
    const { a, b } = swappedFixture()
    const alignment = buildAlignment(a, b)
    expect(alignment.anchorPairs.get('head')).toEqual({ a: 0, b: 0 })
    expect(alignment.anchorPairs.get('tail')).toEqual({ a: 12, b: 12 })
    // 片头（0 秒）与片尾（12 秒）锚点落在零宽 paired 单元上，仍可对照。
    expect(mapAcross(alignment, 'b', 0)).toBeCloseTo(0, 5)
    expect(mapAcross(alignment, 'a', 12)).toBeCloseTo(12, 5)
  })

  it('互换区间内不提供跨录次时码（返回 null 表示缺配），杜绝借位对照', () => {
    const { a, b } = swappedFixture()
    const alignment = buildAlignment(a, b)
    expect(mapAcross(alignment, 'b', 3)).toBeNull()
    expect(mapAcross(alignment, 'a', 3)).toBeNull()
  })
})

describe('buildAlignment · 新版插入独有动作', () => {
  function insertedFixture() {
    const a = [anchor('head', 0, 'head'), anchor('x', 3), anchor('y', 7), anchor('tail', 12, 'tail')]
    const b = [
      anchor('head', 0, 'head'),
      anchor('x', 3),
      anchor('drop', 5),
      anchor('grab', 6.2),
      anchor('y', 9),
      anchor('tail', 12, 'tail'),
    ]
    return { a, b }
  }

  it('独有动作整体标为新版画面段，旧版对应位置是零宽缺配', () => {
    const { a, b } = insertedFixture()
    const cells = buildAlignment(a, b).cells
    const fresh = cells.filter((cell) => cell.kind === 'new')
    expect(fresh).toHaveLength(1)
    expect(fresh[0].b).toEqual({ start: 3, end: 9 })
    expect(fresh[0].a.start).toBe(fresh[0].a.end)
    expect(fresh[0].bOnly.map((item) => item.id)).toEqual(['drop', 'grab'])
  })

  it('paired 区间内做线性时码换算，且各自沿本侧真实时轴', () => {
    const { a, b } = insertedFixture()
    const alignment = buildAlignment(a, b)
    // B 轴 10 秒落在 y(9)→tail(12)，对应 A 轴 y(7)→tail(12)：
    // (10-9)/(12-9) = 1/3 => 7 + 1/3*5 ≈ 8.6667
    const mapped = mapAcross(alignment, 'b', 10)
    expect(mapped).toBeCloseTo(7 + 5 / 3, 5)
    // 反向映射回到原值
    expect(mapAcross(alignment, 'a', mapped!)).toBeCloseTo(10, 5)
  })

  it('落在新版独有段内部时跨录次换算为 null（缺配，不借旧声）', () => {
    const { a, b } = insertedFixture()
    const alignment = buildAlignment(a, b)
    expect(mapAcross(alignment, 'b', 5.5)).toBeNull()
    expect(cellAt(alignment, 'b', 5.5).kind).toBe('new')
  })

  it('边界锚点时间本身仍能映射到对侧锚点', () => {
    const { a, b } = insertedFixture()
    const alignment = buildAlignment(a, b)
    expect(mapAcross(alignment, 'b', 3)).toBeCloseTo(3, 5)
    expect(mapAcross(alignment, 'b', 9)).toBeCloseTo(7, 5)
    expect(mapAcross(alignment, 'a', 7)).toBeCloseTo(9, 5)
  })
})

describe('buildAlignment · 单边缺失', () => {
  it('旧版多出的动作成为 gap 单元，新版侧为零宽占位', () => {
    const a = [anchor('head', 0, 'head'), anchor('legacy', 5), anchor('tail', 12, 'tail')]
    const b = [anchor('head', 0, 'head'), anchor('tail', 12, 'tail')]
    const cells = buildAlignment(a, b).cells
    const gap = cells.find((cell) => cell.kind === 'gap')
    expect(gap).toBeDefined()
    expect(gap!.a).toEqual({ start: 0, end: 12 })
    expect(gap!.b.start).toBe(gap!.b.end)
    expect(mapAcross(buildAlignment(a, b), 'a', 5)).toBeNull()
  })

  it('完全相同的锚点序列产生全部 paired、零独占单元', () => {
    const anchors = [anchor('head', 0, 'head'), anchor('x', 4), anchor('tail', 12, 'tail')]
    const cells = buildAlignment(anchors, anchors).cells
    expect(cells.every((cell) => cell.kind === 'paired')).toBe(true)
  })
})
