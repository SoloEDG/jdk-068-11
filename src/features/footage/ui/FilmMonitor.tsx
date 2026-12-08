import { useEffect, useRef, type ReactNode } from 'react'
import { Aperture } from 'lucide-react'
import { frameTime, type Take } from '../../../shared/timeline'
import { drawFrame } from '../lib/drawFrame'
import { clip, surfaceAt } from '../model/clip'

export function FilmMonitor({ time, picture, missing, transport }: {
  time: number
  picture: Take['picture']
  /** 当前时码在对侧录次没有对应画面（缺配），不借用对侧声音或画面。 */
  missing: boolean
  transport: ReactNode
}) {
  const screen = useRef<HTMLCanvasElement>(null)
  const material = surfaceAt(time)

  useEffect(() => {
    const context = screen.current?.getContext('2d')
    if (context) drawFrame(context, time, picture)
  }, [time, picture])

  return (
    <section className="monitor" aria-labelledby="monitor-heading">
      <div className="section-heading monitor-heading">
        <div>
          <span className="section-kicker"><Aperture size={13} /> 画面监看</span>
          <h2 id="monitor-heading">《{clip.title}》</h2>
        </div>
        <span className="tiny-type">{picture === 'retake' ? '新版 · 放下回抓' : '旧版 · 一次落包'} · 12 秒 / 24 FPS</span>
      </div>
      <div className="film-window" data-missing={missing}>
        <canvas ref={screen} width={clip.width} height={clip.height} aria-label="闭馆之后短片画面" />
        <span className="frame-time">{frameTime(time)}</span>
        <span className="surface-tag" data-surface={material.name}><i />{material.label}</span>
        {missing && (
          <div className="missing-overlay" role="status">
            <strong>缺配</strong>
            <span>该段仅单侧有画面，对侧无对应动作，不借用声音</span>
          </div>
        )}
      </div>
      {transport}
    </section>
  )
}
