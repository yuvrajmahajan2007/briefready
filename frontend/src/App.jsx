import React, { useState, useEffect, useMemo } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  HelpCircle,
  Loader2,
  Plus,
  Quote,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react'

const STORAGE_KEY_TEXT = 'briefready_raw_text_v1'
const STORAGE_KEY_ANALYSIS = 'briefready_analysis_v1'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const SAMPLE_REQUEST =
  'Hi! Build a modern, simple website for my bakery ASAP. It should have a Home page and a contact form. Looking for something clean and user-friendly.'

const STATUS_STYLES = {
  Confirmed: {
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
    icon: CheckCircle2,
  },
  'Unclear / To be confirmed': {
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    icon: AlertTriangle,
  },
  Missing: {
    badge: 'bg-rose-50 text-rose-800 border-rose-200',
    dot: 'bg-rose-500',
    icon: XCircle,
  },
}

const PRIORITY_STYLES = {
  High: 'bg-rose-100 text-rose-800 border-rose-200',
  Medium: 'bg-amber-100 text-amber-800 border-amber-200',
}

function StatusBadge({ status }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES['Unclear / To be confirmed']
  const Icon = style.icon
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style.badge}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      {status}
    </span>
  )
}

function CopyButton({ label, onCopy, copied }) {
  return (
    <button
      type="button"
      onClick={onCopy}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
        copied
          ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
      }`}
    >
      {copied ? (
        <>
          <ClipboardCheck className="h-3.5 w-3.5" />
          Copied!
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" />
          {label}
        </>
      )}
    </button>
  )
}

export default function App() {
  const [rawText, setRawText] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_TEXT) || ''
    } catch {
      return ''
    }
  })

  const [analysis, setAnalysis] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_ANALYSIS)
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [copiedKey, setCopiedKey] = useState('')
  const [newChecklistTask, setNewChecklistTask] = useState('')
  const [newQuestionText, setNewQuestionText] = useState('')
  const [backendStatus, setBackendStatus] = useState('checking')

  // Check backend health once on mount
  useEffect(() => {
    let active = true
    fetch(`${API_BASE}/health`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Unhealthy'))))
      .then(() => {
        if (active) setBackendStatus('online')
      })
      .catch(() => {
        if (active) setBackendStatus('offline')
      })
    return () => {
      active = false
    }
  }, [])

  // Auto-save raw text to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_TEXT, rawText)
    } catch {
      // ignore storage quota errors
    }
  }, [rawText])

  // Auto-save analysis (including inline edits) to localStorage
  useEffect(() => {
    try {
      if (analysis) {
        localStorage.setItem(STORAGE_KEY_ANALYSIS, JSON.stringify(analysis))
      } else {
        localStorage.removeItem(STORAGE_KEY_ANALYSIS)
      }
    } catch {
      // ignore storage quota errors
    }
  }, [analysis])

  const liveStats = useMemo(() => {
    if (!analysis) return null
    const items = analysis.items || []
    return {
      confirmed: items.filter((i) => i.display_status === 'Confirmed').length,
      unclear: items.filter((i) => i.display_status === 'Unclear / To be confirmed').length,
      missing: items.filter((i) => i.display_status === 'Missing').length,
      vague: (analysis.vague_flags || []).length,
      questions: (analysis.questions || []).length,
    }
  }, [analysis])

  async function handleAnalyze(textOverride) {
    const targetText = (textOverride ?? rawText).trim()
    if (!targetText) {
      setError('Paste a client project request first, or click "Load sample".')
      return
    }
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`${API_BASE}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: targetText }),
      })
      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}))
        throw new Error(errBody.detail || `Server responded with ${response.status}`)
      }
      const data = await response.json()
      setAnalysis(data)
      setBackendStatus('online')
    } catch (err) {
      setError(
        `Could not reach BriefReady API at ${API_BASE}. Make sure the FastAPI backend is running. (${err.message})`
      )
      setBackendStatus('offline')
    } finally {
      setLoading(false)
    }
  }

  function handleLoadSample() {
    setRawText(SAMPLE_REQUEST)
    setError('')
    handleAnalyze(SAMPLE_REQUEST)
  }

  function handleReset() {
    setRawText('')
    setAnalysis(null)
    setError('')
    setCopiedKey('')
  }

  async function copyText(key, text) {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = text
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
    }
    setCopiedKey(key)
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? '' : prev))
    }, 1800)
  }

  // Inline Brief Editors
  function updateBriefField(id, patch) {
    setAnalysis((prev) => ({
      ...prev,
      brief: prev.brief.map((field) => (field.id === id ? { ...field, ...patch } : field)),
    }))
  }

  // Inline Checklist Editors
  function updateChecklistItem(id, patch) {
    setAnalysis((prev) => ({
      ...prev,
      checklist: prev.checklist.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }))
  }

  function addChecklistItem() {
    const trimmed = newChecklistTask.trim()
    if (!trimmed || !analysis) return
    const item = {
      id: `chk-custom-${Date.now()}`,
      dimension: 'Custom',
      task: trimmed,
      status: 'Unclear / To be confirmed',
      checked: false,
      quote: null,
    }
    setAnalysis((prev) => ({
      ...prev,
      checklist: [...prev.checklist, item],
    }))
    setNewChecklistTask('')
  }

  function removeChecklistItem(id) {
    setAnalysis((prev) => ({
      ...prev,
      checklist: prev.checklist.filter((item) => item.id !== id),
    }))
  }

  // Inline Questions Editors
  function updateQuestion(id, patch) {
    setAnalysis((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)),
    }))
  }

  function addQuestion() {
    const trimmed = newQuestionText.trim()
    if (!trimmed || !analysis) return
    const item = {
      id: `q-custom-${Date.now()}`,
      dimension: 'Custom',
      priority: 'Medium',
      question: trimmed,
      reason: 'Added manually during review.',
    }
    setAnalysis((prev) => ({
      ...prev,
      questions: [...prev.questions, item],
    }))
    setNewQuestionText('')
  }

  function removeQuestion(id) {
    setAnalysis((prev) => ({
      ...prev,
      questions: prev.questions.filter((q) => q.id !== id),
    }))
  }

  // Copy Formatters
  function formatBriefForCopy() {
    if (!analysis) return ''
    const lines = [
      'PROJECT BRIEF (Zero-Assumption Draft — BriefReady)',
      '='.repeat(50),
      '',
    ]
    analysis.brief.forEach((f) => {
      lines.push(`${f.label} [${f.status}]`)
      lines.push(`  ${f.value}`)
      if (f.quote) lines.push(`  Source quote: "${f.quote}"`)
      lines.push('')
    })
    return lines.join('\n').trim()
  }

  function formatChecklistForCopy() {
    if (!analysis) return ''
    const lines = ['DELIVERABLES CHECKLIST', '='.repeat(24), '']
    analysis.checklist.forEach((c) => {
      const mark = c.checked ? 'x' : ' '
      lines.push(`- [${mark}] ${c.task} (${c.dimension} — ${c.status})`)
    })
    return lines.join('\n').trim()
  }

  function formatQuestionsForCopy() {
    if (!analysis) return ''
    const lines = [
      'Hi! Before we finalize scope and timeline, could you please confirm a few quick details?',
      '',
    ]
    analysis.questions.forEach((q, idx) => {
      lines.push(`${idx + 1}. [${q.priority}] ${q.question}`)
    })
    return lines.join('\n').trim()
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-slate-900">BriefReady</h1>
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 border border-indigo-200">
                  Zero-Assumption MVP
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Team VitalSpark · Yuvraj Prafulla Mahajan
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                backendStatus === 'online'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : backendStatus === 'offline'
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-slate-200 bg-slate-100 text-slate-600'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  backendStatus === 'online'
                    ? 'bg-emerald-500'
                    : backendStatus === 'offline'
                    ? 'bg-rose-500'
                    : 'bg-slate-400'
                }`}
              />
              {backendStatus === 'online'
                ? 'API Connected'
                : backendStatus === 'offline'
                ? 'API Offline'
                : 'Checking API'}
            </span>
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Load sample
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Error Banner */}
        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Summary Stats Bar */}
        {liveStats && (
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-emerald-200 bg-white p-3 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Confirmed</div>
              <div className="mt-1 text-2xl font-bold text-emerald-700">{liveStats.confirmed}</div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-white p-3 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Unclear</div>
              <div className="mt-1 text-2xl font-bold text-amber-700">{liveStats.unclear}</div>
            </div>
            <div className="rounded-xl border border-rose-200 bg-white p-3 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Missing</div>
              <div className="mt-1 text-2xl font-bold text-rose-700">{liveStats.missing}</div>
            </div>
            <div className="rounded-xl border border-orange-200 bg-white p-3 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Vague Terms</div>
              <div className="mt-1 text-2xl font-bold text-orange-700">{liveStats.vague}</div>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-xl border border-indigo-200 bg-white p-3 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Client Questions</div>
              <div className="mt-1 text-2xl font-bold text-indigo-700">{liveStats.questions}</div>
            </div>
          </div>
        )}

        {/* Main Split-Screen Workspace */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* LEFT COLUMN: Original Request, Vague-Term Warnings, Quote-Grounded Classification */}
          <div className="space-y-6 lg:col-span-5">
            {/* Input / Original Wording Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-slate-700" />
                  <h2 className="text-sm font-bold text-slate-900">
                    Original Client Request
                  </h2>
                </div>
                <span className="text-[11px] font-medium text-slate-400">
                  Auto-saved locally
                </span>
              </div>

              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                rows={6}
                placeholder="Paste a client email, WhatsApp chat, or project message here..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500">
                  {rawText.trim().length} characters
                </span>
                <button
                  type="button"
                  onClick={() => handleAnalyze()}
                  disabled={loading}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-60 transition"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Analyzing…
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" />
                      Analyze &amp; Verify Quotes
                    </>
                  )}
                </button>
              </div>

              {analysis?.original_text && (
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <Quote className="h-3.5 w-3.5" />
                    Pinned Original Wording (Analyzed Snapshot)
                  </div>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                    {analysis.original_text}
                  </p>
                </div>
              )}
            </section>

            {/* Vague-Term Detector */}
            {analysis && (
              <section className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    <h2 className="text-sm font-bold text-slate-900">
                      Vague-Term Warnings
                    </h2>
                  </div>
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                    {analysis.vague_flags.length} flagged
                  </span>
                </div>

                {analysis.vague_flags.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No ambiguous trigger words detected in the pasted text.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {analysis.vague_flags.map((flag) => (
                      <li
                        key={flag.id}
                        className="rounded-xl border border-amber-100 bg-amber-50/50 p-3"
                      >
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-amber-200/80 px-1.5 py-0.5 text-xs font-bold text-amber-950">
                            {flag.term}
                          </span>
                          <span className="text-[11px] font-medium text-amber-800">
                            Needs clarification
                          </span>
                        </div>
                        <blockquote className="mt-2 border-l-2 border-amber-400 pl-2.5 text-xs italic text-slate-700">
                          &ldquo;{flag.sentence}&rdquo;
                        </blockquote>
                        <p className="mt-1.5 text-xs text-slate-600">{flag.reason}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {/* 3-Tier Classification with Verified Quotes */}
            {analysis && (
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-indigo-600" />
                    <h2 className="text-sm font-bold text-slate-900">
                      Quote-Grounded Classification
                    </h2>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500">
                    6 core dimensions
                  </span>
                </div>

                <ul className="space-y-3">
                  {analysis.items.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            {item.dimension}
                          </div>
                          <div className="text-sm font-semibold text-slate-900">
                            {item.label}
                          </div>
                        </div>
                        <StatusBadge status={item.display_status} />
                      </div>

                      <p className="mt-1.5 text-xs text-slate-700">{item.value}</p>

                      {item.quote ? (
                        <blockquote className="quote-bar mt-2 bg-white py-1.5 pl-2.5 pr-2 text-xs italic text-slate-700 rounded-r">
                          &ldquo;{item.quote}&rdquo;
                        </blockquote>
                      ) : null}

                      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                        <span
                          className={`inline-block h-1.5 w-1.5 rounded-full ${
                            item.verified ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        {item.verification_note}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {/* RIGHT COLUMN: Editable Brief, Editable Checklist, Prioritized Questions */}
          <div className="space-y-6 lg:col-span-7">
            {!analysis ? (
              <div className="flex h-full min-h-[380px] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white p-8 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <h2 className="mt-4 text-lg font-bold text-slate-900">
                  No assumptions. Every confirmed fact is quoted.
                </h2>
                <p className="mt-2 max-w-md text-sm text-slate-500">
                  Paste a client message on the left and click{' '}
                  <strong>Analyze &amp; Verify Quotes</strong> to generate an editable project
                  brief, deliverables checklist, and prioritized questions.
                </p>
                <button
                  type="button"
                  onClick={handleLoadSample}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 transition"
                >
                  <Sparkles className="h-4 w-4" />
                  Try the Bakery Sample
                </button>
              </div>
            ) : (
              <>
                {/* Editable Project Brief */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        Editable Project Brief
                      </h2>
                      <p className="text-xs text-slate-500">
                        Built strictly from confirmed details. Unresolved items are marked{' '}
                        <span className="font-semibold text-slate-700">To be confirmed</span>.
                      </p>
                    </div>
                    <CopyButton
                      label="Copy Brief"
                      copied={copiedKey === 'brief'}
                      onCopy={() => copyText('brief', formatBriefForCopy())}
                    />
                  </div>

                  <div className="space-y-3">
                    {analysis.brief.map((field) => (
                      <div
                        key={field.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor={field.id}
                            className="text-xs font-bold uppercase tracking-wide text-slate-700"
                          >
                            {field.label}
                          </label>
                          <select
                            aria-label={`${field.label} status`}
                            value={field.status}
                            onChange={(e) => updateBriefField(field.id, { status: e.target.value })}
                            className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
                          >
                            <option value="Confirmed">Confirmed</option>
                            <option value="Unclear / To be confirmed">
                              Unclear / To be confirmed
                            </option>
                            <option value="Missing">Missing</option>
                          </select>
                        </div>

                        <textarea
                          id={field.id}
                          rows={2}
                          value={field.value}
                          onChange={(e) => updateBriefField(field.id, { value: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                        />

                        {field.quote && (
                          <p className="mt-1.5 text-[11px] italic text-slate-500">
                            Source quote: &ldquo;{field.quote}&rdquo;
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                {/* Editable Deliverables Checklist */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        Deliverables Checklist
                      </h2>
                      <p className="text-xs text-slate-500">
                        Edit tasks inline, check off items, or add new deliverables.
                      </p>
                    </div>
                    <CopyButton
                      label="Copy Checklist"
                      copied={copiedKey === 'checklist'}
                      onCopy={() => copyText('checklist', formatChecklistForCopy())}
                    />
                  </div>

                  <ul className="space-y-2">
                    {analysis.checklist.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
                      >
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={(e) =>
                            updateChecklistItem(item.id, { checked: e.target.checked })
                          }
                          className="mt-2 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <input
                            type="text"
                            value={item.task}
                            onChange={(e) =>
                              updateChecklistItem(item.id, { task: e.target.value })
                            }
                            className={`w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm focus:border-slate-300 focus:bg-white focus:outline-none ${
                              item.checked ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          />
                          <div className="flex flex-wrap items-center gap-2 px-2">
                            <span className="text-[11px] font-medium text-slate-500">
                              {item.dimension}
                            </span>
                            <StatusBadge status={item.status} />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeChecklistItem(item.id)}
                          aria-label="Remove checklist item"
                          className="mt-1 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={newChecklistTask}
                      onChange={(e) => setNewChecklistTask(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && addChecklistItem()}
                      placeholder="Add a deliverable item..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                    />
                    <button
                      type="button"
                      onClick={addChecklistItem}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                </section>

                {/* Prioritized Client Questions */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <HelpCircle className="mt-0.5 h-5 w-5 text-indigo-600 shrink-0" />
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Prioritized Client Questions
                        </h2>
                        <p className="text-xs text-slate-500">
                          Ready to copy and send to the client to clear every assumption.
                        </p>
                      </div>
                    </div>
                    <CopyButton
                      label="Copy Questions"
                      copied={copiedKey === 'questions'}
                      onCopy={() => copyText('questions', formatQuestionsForCopy())}
                    />
                  </div>

                  <ol className="space-y-2.5">
                    {analysis.questions.map((q, idx) => (
                      <li
                        key={q.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                      >
                        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-500">#{idx + 1}</span>
                            <select
                              aria-label={`Priority for question ${idx + 1}`}
                              value={q.priority}
                              onChange={(e) =>
                                updateQuestion(q.id, { priority: e.target.value })
                              }
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-bold focus:outline-none ${
                                PRIORITY_STYLES[q.priority] || PRIORITY_STYLES.Medium
                              }`}
                            >
                              <option value="High">High</option>
                              <option value="Medium">Medium</option>
                            </select>
                            <span className="text-[11px] font-medium text-slate-500">
                              {q.dimension}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeQuestion(q.id)}
                            aria-label="Remove question"
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <textarea
                          rows={2}
                          value={q.question}
                          onChange={(e) => updateQuestion(q.id, { question: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                        />
                        {q.reason && (
                          <p className="mt-1 text-[11px] text-slate-500">Why ask: {q.reason}</p>
                        )}
                      </li>
                    ))}
                  </ol>

                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={newQuestionText}
                      onChange={(e) => setNewQuestionText(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && addQuestion()}
                      placeholder="Add a custom client question..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                    />
                    <button
                      type="button"
                      onClick={addQuestion}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      </main>

      <footer className="mt-8 border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
        BriefReady · Built by Team VitalSpark (Yuvraj Prafulla Mahajan) · Local MVP — Zero external
        API keys required
      </footer>
    </div>
  )
}
