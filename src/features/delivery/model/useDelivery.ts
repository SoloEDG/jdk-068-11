import { useRef, useState } from 'react'
import type { Take } from '../../../shared/timeline'
import { selectFormat, saveMovie } from '../lib/format'
import { recordMovie } from '../lib/recordMovie'

export function useDelivery() {
  const [format] = useState(selectFormat)
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState(0)
  const [message, setMessage] = useState('')
  const busy = useRef(false)

  async function exportTake(samples: Float32Array, title: string, take: number, picture: Take['picture']) {
    if (!format || busy.current) return
    busy.current = true
    setRunning(true)
    setProgress(0)
    setMessage('')
    try {
      // 导出始终沿被选画面版本自己的真实时轴逐帧绘制，不做跨录次重映射。
      const blob = await recordMovie(samples, format.mimeType, picture, setProgress)
      const suffix = picture === 'retake' ? '新版' : '旧版'
      saveMovie(blob, title + ' - 录次 ' + take + '（' + suffix + '）.' + format.extension)
      setMessage('已按' + suffix + '真实时轴导出录次 ' + take + ' 的成片。')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '无法编码成片，请重试。')
    } finally {
      busy.current = false
      setRunning(false)
    }
  }

  return { format, running, progress, message, exportTake }
}
