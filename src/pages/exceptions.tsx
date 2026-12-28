import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronDown, ChevronRight, CircleCheck, Lock, PanelLeft, PanelRight, ShieldAlert, TriangleAlert, X } from 'lucide-react'
import { toast } from 'sonner'
import { Banner, InlineNote, PageHeader, StatusPill } from '@/components/bits'
import { AdjustForm, RejectForm } from '@/components/review-dialogs'
import { Button } from '@/components/ui/button'
import { kamiApi } from '@/lib/api'
import { clockLabel, cn, formatTimestamp, payableLabel } from '@/lib/format'
import { useAppState } from '@/lib/state'
import type { AttendanceRecord } from '@/lib/types'

function computedLine(record: AttendanceRecord) {
  const { calc } = record
  const parts = [`Late ${calc.late_minutes > 0 ? `${calc.late_minutes} min` : '—'}`]
  if (calc.early_minutes > 0) parts.push(`Early out ${calc.early_minutes} min`)
  parts.push(`OT ${calc.ot_minutes > 0 ? `${calc.ot_minutes} min` : '—'}`)
  parts.push(`Payable ${payableLabel(calc.payable_minutes)}`)
  return parts.join(' · ')
}

function resolutionTitle(record: AttendanceRecord) {
  const { review, calc } = record
  if (!review) return '—'
  if (review.action === 'rejected') return 'Excluded from this payroll run'
  if (review.action === 'approved') {
    const flags = calc.exceptions.map((flag) => flag.label).join(', ')
    return flags ? `Accepted computed result — ${flags}` : 'Accepted computed result'
  }
  const parts = [`Effective ${clockLabel(calc.effective_clock_in)} → ${clockLabel(calc.effective_clock_out)}`]
  if (review.excused_late) parts.push('late excused')
  return parts.join(' · ')
}

function ReviewNote({ note }: { note: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="mt-1.5">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        title={open ? 'Hide note' : 'Show note'}
        className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-muted-foreground underline decoration-dotted underline-offset-2 transition-colors hover:text-foreground hover:decoration-solid"
      >
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        Note
      </button>
      {open && (
        <p className="mt-1.5 rounded-md bg-[#eeeeee] px-2.5 py-1.5 break-all text-xs leading-relaxed text-muted-foreground">
          “{note}”
        </p>
      )}
    </div>
  )
}

export default function ExceptionsPage() {
  const { state, applyState, refresh } = useAppState()
  const [adjusting, setAdjusting] = useState<AttendanceRecord | null>(null)
  const [rejecting, setRejecting] = useState<AttendanceRecord | null>(null)
  const [undoing, setUndoing] = useState<AttendanceRecord | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [undoBusy, setUndoBusy] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [activeTab, setActiveTab] = useState<'pending' | 'resolved'>('pending')
  const [toolCollapsed, setToolCollapsed] = useState(false)

  if (!state) return null

  const locked = state.payroll.submitted
  const pending = state.records.filter((record) => record.calc.status === 'needs_review')
  const resolved = state.records
    .filter((record) => !!record.review)
    .sort((a, b) => (b.review?.reviewed_at ?? '').localeCompare(a.review?.reviewed_at ?? ''))
  const selected = pending.find((record) => record.id === selectedId) ?? pending[0] ?? null

  const tool: { mode: 'adjust' | 'reject'; record: AttendanceRecord } | null = adjusting
    ? { mode: 'adjust', record: adjusting }
    : rejecting
      ? { mode: 'reject', record: rejecting }
      : null

  function openTool(mode: 'adjust' | 'reject', record: AttendanceRecord) {
    setSelectedId(record.id)
    setAdjusting(mode === 'adjust' ? record : null)
    setRejecting(mode === 'reject' ? record : null)
    setToolCollapsed(false)
  }

  function closeTool() {
    setAdjusting(null)
    setRejecting(null)
  }

  function selectRecord(record: AttendanceRecord) {
    setSelectedId(record.id)
    closeTool()
  }

  async function approve(record: AttendanceRecord) {
    setBusyId(record.id)
    try {
      const next = await kamiApi.review(record.id, { action: 'approve' })
      applyState(next)
      const updated = next.records.find((item) => item.id === record.id)
      toast.success(`Approved — ${record.employee.name}, ${payableLabel(updated?.calc.payable_minutes)} held for the register`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not approve this record.')
      refresh()
    } finally {
      setBusyId(null)
    }
  }

  async function undo() {
    if (!undoing) return
    setUndoBusy(true)
    try {
      const next = await kamiApi.undoReview(undoing.id)
      applyState(next)
      toast.success(`${undoing.employee.name}: review cleared — back in the queue`)
      setUndoing(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not clear this review.')
    } finally {
      setUndoBusy(false)
    }
  }

  return (
    <div className="flex grow flex-col">
      <PageHeader
        eyebrow={`Manager review · ${state.manager.name}`}
        title="Resolve every exception before payroll."
        description="Late arrivals, early departures, missing punches and unusual overtime all wait here. Approve the computed result, adjust the day, or reject it."
      />

      {locked && (
        <div className="shrink-0 pt-4 pb-2">
          <Banner
            tone="info"
            icon={<Lock className="h-4 w-4" aria-hidden="true" />}
            action={
              <Link to="/payroll">
                <Button variant="outline" size="sm">
                  Go to payroll
                </Button>
              </Link>
            }
          >
            This register has been sent to KAMI Payroll. Reopen the run on the Payroll page to change a review.
          </Banner>
        </div>
      )}

      <div className="mb-5">
        <InlineNote>
          A decision applies to the whole day. <span className="font-semibold text-foreground">Approve</span> accepts the computed
          hours, <span className="font-semibold text-foreground">Adjust</span> can fix times or excuse a late arrival with a note, and{' '}
          <span className="font-semibold text-foreground">Reject</span> removes the day from the run.
        </InlineNote>
      </div>

      <div
        role="tablist"
        aria-label="Exception views"
        className="-mx-4 flex shrink-0 overflow-x-auto border-b border-border sm:-mx-6 lg:-mx-10"
      >
        {(
          [
            { id: 'pending', label: 'Waiting on review', count: pending.length, icon: ShieldAlert },
            { id: 'resolved', label: 'Resolved', count: resolved.length, icon: CircleCheck },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`panel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'relative flex shrink-0 items-center gap-3 px-4 py-3.5 text-left text-sm transition-colors sm:min-w-56',
                isActive
                  ? 'font-semibold text-[#0b57d0] hover:bg-[#eeeeee]'
                  : 'font-medium text-muted-foreground hover:bg-[#eeeeee] hover:text-foreground',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{tab.label}</span>
              <span
                className={cn(
                  'tnum ml-auto font-mono text-xs font-semibold',
                  isActive ? 'text-[#0b57d0]' : 'text-muted-foreground',
                )}
              >
                {tab.count}
              </span>
              {isActive && (
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] bg-[#0b57d0]" />
              )}
            </button>
          )
        })}
      </div>

      {activeTab === 'pending' && (
        <div
          id="panel-pending"
          role="tabpanel"
          aria-labelledby="tab-pending"
          className={cn(
            '-mx-4 grid grow gap-6 px-4 sm:-mx-6 sm:px-6 lg:-mx-10 lg:gap-0 lg:px-0',
            tool
              ? toolCollapsed
                ? 'lg:grid-cols-[19rem_minmax(0,1fr)_3.25rem]'
                : 'lg:grid-cols-[19rem_minmax(0,1fr)_23rem]'
              : 'lg:grid-cols-[19rem_minmax(0,1fr)]',
          )}
        >
          <aside className="min-w-0 border-b border-border lg:relative lg:border-r lg:border-b-0">
            {pending.length === 0 ? (
              <p className="py-6 text-[13px] leading-relaxed text-muted-foreground lg:pl-10 lg:pr-6">
                No exceptions are waiting for review.
              </p>
            ) : (
              <div className="-mx-4 sm:-mx-6 lg:absolute lg:inset-0 lg:mx-0 lg:overflow-y-auto lg:overscroll-y-contain">
                {pending.map((record) => {
                  const isSelected = selected?.id === record.id
                  const { calc, employee } = record
                  const reasonSummary =
                    calc.exceptions.length === 0
                      ? '—'
                      : calc.exceptions.length === 1
                        ? calc.exceptions[0].label
                        : `${calc.exceptions[0].label} +${calc.exceptions.length - 1}`
                  const reasonTitle = calc.exceptions.map((flag) => flag.label).join(', ')
                  return (
                    <button
                      key={record.id}
                      type="button"
                      onClick={() => selectRecord(record)}
                      aria-pressed={isSelected}
                      className={cn(
                        'w-full border-b border-border px-4 py-2 text-left transition-colors sm:px-6 lg:pl-10 lg:pr-6',
                        isSelected ? 'bg-[#eeeeee]' : 'hover:bg-[#eeeeee]',
                      )}
                    >
                      <span className="flex items-baseline gap-2">
                        <span className="min-w-0 truncate text-[13px] font-semibold text-muted-foreground">{employee.name}</span>
                        <span
                          title={reasonTitle || undefined}
                          className="shrink-0 text-xs font-medium text-warning-ink"
                        >
                          {reasonSummary}
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </aside>

          <section aria-labelledby="selected-heading" className="min-w-0 pb-16 lg:pt-5 lg:pr-10 lg:pl-8">
            {selected ? (
              (() => {
                const { calc, employee, review } = selected
                const missingPunch = calc.missing_clock_in || calc.missing_clock_out || calc.invalid_times
                const busy = busyId === selected.id
                const priorAdjust = review?.action === 'adjusted' ? review : null
                const metrics = [
                  { label: 'Late', value: calc.late_minutes > 0 ? `${calc.late_minutes} min` : '—' },
                  { label: 'Early out', value: calc.early_minutes > 0 ? `${calc.early_minutes} min` : '—' },
                  { label: 'OT credited', value: calc.ot_minutes > 0 ? `${calc.ot_minutes} min` : '—' },
                  { label: 'Payable', value: payableLabel(calc.payable_minutes) },
                ]
                return (
                  <article>
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
                      <div>
                        <p className="text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase">
                          Selected exception
                        </p>
                        <h2 id="selected-heading" className="mt-1 text-xl font-semibold tracking-tight text-foreground">
                          {employee.name}
                        </h2>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {employee.code} · {employee.role} · {employee.site}
                        </p>
                      </div>
                      <StatusPill status={calc.status} />
                    </div>

                    <div className="grid grid-cols-2 gap-4 border-b border-border py-5 sm:grid-cols-4">
                      {metrics.map((metric) => (
                        <div key={metric.label}>
                          <p className="text-[10px] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                            {metric.label}
                          </p>
                          <p className="tnum mt-1 font-mono text-sm font-semibold text-foreground">{metric.value}</p>
                        </div>
                      ))}
                    </div>

                    <div className="py-5">
                      <p className="tnum font-mono text-[13px] font-semibold text-foreground">
                        {clockLabel(calc.effective_clock_in)} <span className="text-muted-foreground">→</span>{' '}
                        {calc.effective_clock_out ? clockLabel(calc.effective_clock_out) : 'no clock-out'}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">{computedLine(selected)}</p>
                    </div>

                    <div className="border-t border-border py-5">
                      <h3 className="text-sm font-semibold text-foreground">Reason for review</h3>
                      <ul className="mt-3 space-y-2">
                        {calc.exceptions.map((flag) => (
                          <li key={flag.code} className="flex items-start gap-2 text-[13px] leading-relaxed text-muted-foreground">
                            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-ink" aria-hidden="true" />
                            <span>
                              <span className="font-semibold text-foreground">{flag.label}.</span> {flag.detail}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {priorAdjust && (
                        <p className="mt-3 text-xs text-muted-foreground">
                          Currently adjusted by {priorAdjust.reviewed_by}
                          {priorAdjust.note ? ` — “${priorAdjust.note}”` : ''}
                        </p>
                      )}
                    </div>

                    {missingPunch && (
                      <p className="border-t border-border py-4 text-xs leading-relaxed text-warning-ink">
                        This day has an incomplete punch, so there are no payable hours yet. Use{' '}
                        <span className="font-semibold">Adjust</span> to enter the missing time, or{' '}
                        <span className="font-semibold">Reject</span> the day.
                      </p>
                    )}

                    <div className="flex flex-wrap justify-end border-t border-border pt-5">
                      <div className="flex w-full divide-x divide-border border border-border sm:inline-flex sm:w-auto">
                        <button
                          type="button"
                          onClick={() => approve(selected)}
                          disabled={locked || busy || missingPunch}
                          title={
                            missingPunch
                              ? 'Enter the missing time with Adjust before approving'
                              : 'Accept the computed hours for this day'
                          }
                          className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center px-4 text-sm font-semibold whitespace-nowrap text-foreground transition-colors hover:bg-[#eeeeee] disabled:pointer-events-none disabled:opacity-45 sm:flex-none"
                        >
                          {busy ? 'Approving…' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openTool('adjust', selected)}
                          disabled={locked || busy}
                          className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center px-4 text-sm font-semibold whitespace-nowrap text-foreground transition-colors hover:bg-[#eeeeee] disabled:pointer-events-none disabled:opacity-45 sm:flex-none"
                        >
                          Adjust
                        </button>
                        <button
                          type="button"
                          onClick={() => openTool('reject', selected)}
                          disabled={locked || busy}
                          className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center px-4 text-sm font-semibold whitespace-nowrap text-destructive transition-colors hover:bg-destructive/10 disabled:pointer-events-none disabled:opacity-45 sm:flex-none"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })()
            ) : (
              <div className="flex min-h-64 flex-col items-center justify-center gap-2 py-12 text-center">
                <CircleCheck className="h-8 w-8 text-success" aria-hidden="true" />
                <p className="text-sm font-semibold text-foreground">All exceptions are resolved</p>
                <p className="max-w-md text-[13px] leading-relaxed text-muted-foreground">
                  Nothing is blocking the register. Check the calculated hours and send them on to KAMI Payroll when you&apos;re ready.
                </p>
                <Link to="/payroll" className="mt-1">
                  <Button size="sm" variant="outline">
                    Open payroll register
                  </Button>
                </Link>
              </div>
            )}
          </section>

          {tool && (
            <aside className="min-w-0 border-t border-border bg-card lg:relative lg:border-t-0 lg:border-l">
              {toolCollapsed ? (
                <div className="flex items-center gap-2 px-4 py-2.5 lg:absolute lg:inset-0 lg:flex-col lg:items-center lg:gap-3 lg:px-0 lg:py-4">
                  <button
                    type="button"
                    onClick={() => setToolCollapsed(false)}
                    title="Expand tool"
                    className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[#eeeeee] hover:text-foreground"
                  >
                    <PanelRight className="h-4 w-4" />
                  </button>
                  <span className="truncate text-xs font-semibold text-muted-foreground lg:[writing-mode:vertical-rl] lg:rotate-180">
                    {tool.mode === 'adjust' ? 'Adjust' : 'Reject'}
                  </span>
                </div>
              ) : (
                <div className="flex flex-col">
                  <header className="flex shrink-0 items-center justify-end gap-3 px-4 py-0.5">
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => setToolCollapsed(true)}
                        title="Collapse tool"
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[#eeeeee] hover:text-foreground"
                      >
                        <PanelLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={closeTool}
                        title="Close tool"
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[#eeeeee] hover:text-foreground"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </header>
                  <div className="px-4 py-4">
                    {tool.mode === 'adjust' ? (
                      <AdjustForm record={tool.record} onClose={closeTool} />
                    ) : (
                      <RejectForm record={tool.record} onClose={closeTool} />
                    )}
                  </div>
                </div>
              )}
            </aside>
          )}
        </div>
      )}

      {activeTab === 'resolved' && (
        <section id="panel-resolved" role="tabpanel" aria-labelledby="tab-resolved" className="pt-10 pb-16">
          {resolved.length === 0 ? (
            <p className="py-12 text-center text-[13px] text-muted-foreground">
              No decisions yet. Approved, adjusted and rejected records will be logged here with the manager&apos;s note.
            </p>
          ) : (
            <div className="overflow-hidden bg-card">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm">
                  <thead>
                    <tr className="border-b border-border bg-white text-left">
                      <th scope="col" className="py-2 pr-3 pl-4 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                        Employee
                      </th>
                      <th scope="col" className="px-3 py-2 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                        Outcome
                      </th>
                      <th scope="col" className="px-3 py-2 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                        Decision
                      </th>
                      <th scope="col" className="px-3 py-2 text-right text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                        Payable
                      </th>
                      <th scope="col" className="py-2 pr-4 pl-3 text-right text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {resolved.map((record) => {
                      const { review, calc, employee } = record
                      return (
                        <tr
                          key={record.id}
                          className="align-top border-b border-border transition-colors hover:border-foreground/35"
                        >
                          <td className="py-2.5 pr-3 pl-4">
                            <p className="font-semibold whitespace-nowrap text-foreground">{employee.name}</p>
                            <p className="mt-0.5 text-xs whitespace-nowrap text-muted-foreground">{employee.site}</p>
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusPill status={calc.status} />
                          </td>
                          <td className="max-w-[340px] px-3 py-2.5">
                            <p className="text-[13px] leading-relaxed text-foreground">{resolutionTitle(record)}</p>
                            {review?.note &&
                              (review.action === 'adjusted' || review.action === 'rejected' ? (
                                <ReviewNote note={review.note} />
                              ) : (
                                <p className="mt-1 break-all text-xs leading-relaxed text-muted-foreground italic">
                                  “{review.note}”
                                </p>
                              ))}
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              {review?.reviewed_by} · {review ? formatTimestamp(review.reviewed_at) : ''}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <span className="font-mono text-[13px] font-semibold tnum">
                              {calc.status === 'rejected' ? '—' : payableLabel(calc.payable_minutes)}
                            </span>
                          </td>
                          <td className="py-2.5 pr-4 pl-3 text-right">
                            <div className="flex flex-col items-end gap-1.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={locked || undoing?.id === record.id}
                                onClick={() => setUndoing(record)}
                                aria-label={`Undo review for ${employee.name}`}
                              >
                                Undo
                              </Button>
                              {undoing?.id === record.id && (
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[11px] whitespace-nowrap text-muted-foreground">You sure?</span>
                                  <button
                                    type="button"
                                    onClick={undo}
                                    disabled={undoBusy}
                                    title="Confirm undo"
                                    aria-label="Confirm undo"
                                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-foreground transition-colors hover:bg-[#eeeeee] disabled:pointer-events-none disabled:opacity-45"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setUndoing(null)}
                                    disabled={undoBusy}
                                    title="Cancel"
                                    aria-label="Cancel undo"
                                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[#eeeeee] hover:text-foreground disabled:pointer-events-none disabled:opacity-45"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
