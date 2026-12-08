import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { AudioLines, ScanLine } from 'lucide-react'
import { FILM_DURATION, FILM_FPS, frameTime, toolLabels, type Alignment, type Sound, type Cue, type Span, type Tool } from '../../../shared/timeline'
import { toolOrder } from '../../props'
import { describeSound, playheadRatio, syncReport } from '../lib/sync'
import { paintWave } from '../lib/paintWave'

const colors = { step: '#85b5df', cloth: '#b4a1f2', drop: '#f19b76' }

function Wave({ tool, samples }: { tool: Tool; samples: Float32Array }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => { if (canvas.current) paintWave(canvas.current, samples, colors[tool]) }, [samples, tool])
  return <canvas ref={canvas} width="1020" height="39" aria-hidden="true" />
}

const position = (time: number) => (playheadRatio(time) * 100) + '%'

function AlignmentStrip({ alignment, side, onSeek }: {
  alignment: Alignment
  side: 'a' | 'b'
  onSeek: (time: number) => void
}) {
  return (
    <div className="align-strip" aria-label="动作锚点对照">
      {alignment.cells.map((cell, index) => {
        const span = cell[side]
        const widthPct = Math.max(0, (span.end - span.start) / FILM_DURATION * 100)
        const left = position(span.start)
        const exclusive = cell.kind === 'paired' ? [] : side === 'b' ? cell.bOnly : cell.aOnly
        const title = cell.kind === 'paired'
          ? '同一动作区间，可跨录次对照'
          : cell.kind === 'new'
            ? '新版独有画面段（' + cell.bOnly.map((anchor) => anchor.label).join('、') + '）'
            : '缺配空档（' + cell.aOnly.map((anchor) => anchor.label).join('、') + '），仅旧版有画面'
        // 对侧零宽占位不渲染为可点击块，避免在同一时码堆叠不可见按钮。
        if (widthPct === 0) return <span key={index} className="align-zero" style={{ left }} title={title} aria-hidden="true" />
        return (
          <button
            key={index}
            className={'align-cell align-' + cell.kind}
            data-kind={cell.kind}
            style={{ left, width: widthPct + '%' }}
            title={title}
            onClick={() => onSeek(span.start)}>
            {cell.kind !== 'paired' && widthPct > 3 && (
              <span className="align-cell-tag">{cell.kind === 'new' ? '新版独有' : '缺配'}</span>
            )}
            {exclusive.map((anchor) => (
              <span
                key={anchor.id}
                className="align-anchor"
                style={{ left: ((anchor.time - span.start) / FILM_DURATION) * 100 + '%' }}
                title={anchor.label} />
            ))}
          </button>
        )
      })}
    </div>
  )
}

export function Timeline({ cues, time, sounds, tracks, span, locked, take, compare, hasA, alignment, side, counterpart, onCompare, onSeek, onSpan }: {
  cues: Cue[]
  time: number
  sounds: readonly Sound[]
  tracks: Record<Tool, Float32Array>
  span: Span | null
  locked: boolean
  take: number
  compare: 'A' | 'B'
  hasA: boolean
  alignment: Alignment | null
  side: 'a' | 'b'
  counterpart: number | null
  onCompare: (take: 'A' | 'B') => void
  onSeek: (value: number) => void
  onSpan: (span: Span | null) => void
}) {
  const gesture = useRef<{ start: number; x: number } | null>(null)
  const report = useMemo(() => syncReport(cues, sounds), [cues, sounds])
  const [showReport, setShowReport] = useState(false)

  function eventTime(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    return Math.round(playheadRatio((event.clientX - rect.left) / rect.width * FILM_DURATION) * FILM_DURATION * FILM_FPS) / FILM_FPS
  }

  return (
    <section className="timeline" aria-labelledby="timeline-heading">
      <div className="section-heading">
        <div>
          <span className="section-kicker"><AudioLines size={14} /> 同步回看</span>
          <h2 id="timeline-heading">拟音时间轴</h2>
        </div>
        <div className="compare-wrap">
          <button className="offset" aria-expanded={showReport} onClick={() => setShowReport((value) => !value)}>
            平均偏差 <strong>{report.mean === null ? '—' : report.mean + ' ms'}</strong>
            <small>{report.scored} / {cues.length} 点 · 点击回查原片帧</small>
          </button>
          <div className="compare" aria-label="对比录次">
            <button disabled={!hasA || locked} aria-pressed={compare === 'A'} onClick={() => onCompare('A')}>A 修正前</button>
            <button disabled={locked} aria-pressed={compare === 'B'} onClick={() => onCompare('B')}>B 当前</button>
          </div>
        </div>
      </div>
      {showReport && (
        <div className="report-panel" aria-label="平均偏差明细">
          <table>
            <thead>
              <tr><th>动作</th><th>原片帧</th><th>录次帧</th><th>偏差</th><th>计入均值</th></tr>
            </thead>
            <tbody>
              {report.entries.map((entry) => (
                <tr key={entry.cue.time} data-scored={entry.scored}>
                  <td>{entry.cue.label}</td>
                  <td><button className="frame-link" onClick={() => onSeek(entry.cue.time)}>{entry.cueFrame}</button></td>
                  <td>{entry.soundFrame ?? '—'}</td>
                  <td>{entry.offset === null ? '缺音' : (Math.round(entry.offset * 1000) >= 0 ? '+' : '−') + Math.abs(Math.round(entry.offset * 1000)) + ' ms'}</td>
                  <td>{entry.scored ? '是' : '否'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="sequence">
        <div className="lane-labels">
          <span>录次 {String(take).padStart(2, '0')}</span>
          {toolOrder.map((tool) => <strong key={tool}><i style={{ background: colors[tool] }} />{toolLabels[tool]}</strong>)}
        </div>
        <div className="lanes" data-locked={locked} aria-label="时间轴轨道"
          onPointerDown={(event) => {
            if (locked || event.button !== 0) return
            gesture.current = { start: eventTime(event), x: event.clientX }
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={(event) => {
            if (!gesture.current || Math.abs(event.clientX - gesture.current.x) < 6) return
            const here = eventTime(event)
            onSpan({ start: Math.min(gesture.current.start, here), end: Math.max(gesture.current.start, here) })
          }}
          onPointerUp={(event) => {
            if (gesture.current && Math.abs(event.clientX - gesture.current.x) < 6) onSeek(eventTime(event))
            gesture.current = null
          }}
          onLostPointerCapture={() => { gesture.current = null }}>
          {alignment && <AlignmentStrip alignment={alignment} side={side} onSeek={onSeek} />}
          <div className="ruler">{[0, 2, 4, 6, 8, 10, 12].map((second) => <span key={second}>{String(second).padStart(2, '0')}s</span>)}</div>
          {toolOrder.map((tool) => (
            <div className="wave-lane" key={tool}>
              <Wave tool={tool} samples={tracks[tool]} />
              {cues.filter((cue) => cue.tool === tool).map((cue) => (
                <span className="cue-mark" key={cue.time} style={{ left: position(cue.time) }} title={cue.label} />
              ))}
              {sounds.filter((sound) => sound.tool === tool).map((sound) => (
                <span className="sound-mark" key={sound.id + ':' + (sound.from ?? 'origin')} role="img"
                  aria-label={describeSound(sound)} title={describeSound(sound)} style={{ left: position(sound.from ?? sound.time), background: colors[tool] }} />
              ))}
            </div>
          ))}
          {span && <div className="selection" aria-label="补录选区" style={{ left: position(span.start), width: position(span.end - span.start) }} />}
          {counterpart !== null && (
            <div className="ghost-playhead" title={'对侧对应时码 ' + frameTime(counterpart)} style={{ left: position(counterpart) }} />
          )}
          <div className="playhead" style={{ left: position(time) }} />
        </div>
      </div>
      <div className="timeline-foot">
        <ScanLine size={14} />
        <span>点击跳转 · 拖动圈选补录区间 · 同色动作锚点之间方可跨录次对照，虚线空档为缺配</span>
      </div>
    </section>
  )
}
