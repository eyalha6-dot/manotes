import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react'

/** One-line-looking text field that grows to show all of its text (long checklist items wrap instead of being cut). */
export function AutoText({ value, onEnter, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string; onEnter?: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const fit = () => { const el = ref.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` }
  useLayoutEffect(fit, [value])
  useLayoutEffect(() => {
    // Width changes (rotation, desktop resize, fonts loading) change how many lines are needed.
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let w = el.clientWidth
    const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; fit() } })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <textarea ref={ref} rows={1} value={value} dir={value.trim() ? "auto" : "rtl"} {...p}
      onKeyDown={(e) => {
        // Items stay one paragraph: Enter finishes the item instead of adding a line break.
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (onEnter) onEnter(); else e.currentTarget.blur() }
        p.onKeyDown?.(e)
      }}
      onChange={(e) => { if (e.target.value.includes('\n')) e.target.value = e.target.value.replace(/\n+/g, ' '); p.onChange?.(e) }} />
  )
}
