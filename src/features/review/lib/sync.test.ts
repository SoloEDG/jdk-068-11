import { describe, expect, it } from 'vitest'
import { clip } from '../../footage'
import { classicTake, retakeTake } from '../../performance/model/takes'
import { syncReport } from './sync'
import { buildAlignment, mapAcross } from './alignment'

describe('syncReport · 平均偏差可回到参与计算的原片帧', () => {
  it('每个条目带原片帧与录次帧，且只有容差内配对的点计入均值', () => {
    const report = syncReport(clip.cues, classicTake.sounds)
    expect(report.entries).toHaveLength(clip.cues.length)
    for (const entry of report.entries) {
      expect(entry.cueFrame).toMatch(/^\d{2}:\d{2}:\d{2}$/)
      if (entry.scored) {
        expect(entry.offset).not.toBeNull()
        expect(entry.soundFrame).toMatch(/^\d{2}:\d{2}:\d{2}$/)
      } else {
        expect(entry.offset).toBeNull()
        expect(entry.soundFrame).toBeNull()
      }
    }
    const recomputed = report.entries
      .filter((entry) => entry.scored)
      .reduce((sum, entry) => sum + Math.abs(entry.offset!), 0) / report.scored
    expect(report.mean).toBe(Math.round(recomputed * 1000))
  })

  it('缺音点不参与均值，且不返回任何录次帧', () => {
    const partial = classicTake.sounds.slice(0, 3)
    const report = syncReport(clip.cues, partial)
    expect(report.scored).toBe(3)
    expect(report.entries.slice(3).every((entry) => !entry.scored && entry.soundFrame === null)).toBe(true)
  })
})

describe('演示录次 · 先放下再抓回的新版镜头', () => {
  it('两条录次时长相等，新版比旧版多两个独占动作锚点', () => {
    expect(classicTake.anchors.at(-1)!.time).toBe(retakeTake.anchors.at(-1)!.time)
    const classicIds = new Set(classicTake.anchors.map((anchor) => anchor.id))
    const retakeOnly = retakeTake.anchors.filter((anchor) => !classicIds.has(anchor.id))
    expect(retakeOnly.map((anchor) => anchor.label)).toEqual(['纸包放下·落地', '回抓纸包·入手'])
    expect(retakeTake.sounds).toHaveLength(classicTake.sounds.length + 2)
  })

  it('新版独有段内部在旧版无对照（缺配），不映射到旧纸包声时段', () => {
    const alignment = buildAlignment(classicTake.anchors, retakeTake.anchors)
    const freshCells = alignment.cells.filter((cell) => cell.kind === 'new')
    expect(freshCells.length).toBeGreaterThan(0)
    for (const cell of freshCells) {
      expect(cell.a.start).toBe(cell.a.end)
      // 边界锚点本身属于相邻 paired 单元；独有段开区间内部才是缺配。
      for (let t = cell.b.start + 0.02; t < cell.b.end; t += 0.05) {
        expect(mapAcross(alignment, 'b', t)).toBeNull()
      }
    }
  })

  it('片头片尾接触锚点在两条录次中保持可对照', () => {
    const alignment = buildAlignment(classicTake.anchors, retakeTake.anchors)
    expect(alignment.anchorPairs.get('scene-head')).toEqual({ a: 0, b: 0 })
    expect(alignment.anchorPairs.get('scene-tail')).toBeDefined()
    expect(mapAcross(alignment, 'b', 1)).not.toBeNull()
  })

  it('两条录次的画面版本标识与画稿分支一致', () => {
    expect(classicTake.picture).toBe('classic')
    expect(retakeTake.picture).toBe('retake')
  })
})
