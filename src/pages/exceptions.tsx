import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleCheck, Lock, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Banner, InlineNote, PageHeader, StatusPill } from '@/components/bits'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { AdjustDialog, RejectDialog } from '@/components/review-dialogs'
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

export default function ExceptionsPage() {
  const { state, applyState, refresh } = useAppState()
  const [adjusting, setAdjusting] = useState<AttendanceRecord | null>(null)
  const [rejecting, setRejecting] = useState<AttendanceRecord | null>(null)
  const [undoing, setUndoing] = useState<AttendanceRecord | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [undoBusy, setUndoBusy] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(null)

  if (!state) return null

  const locked = state.payroll.submitted
  const pending = state.records.filter((record) => record.calc.status === 'needs_review')
  const resolved = state.records
    .filter((record) => !!record.review)
    .sort((a, b) => (b.review?.reviewed_at ?? '').localeCompare(a.review?.reviewed_at ?? ''))
  const selected = pending.find((record) => record.id === selectedId) ?? pending[0] ?? null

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
    <div>
      <PageHeader
        eyebrow={`Manager review · ${state.manager.name}`}
        title="Resolve every exception before payroll."
        description="Late arrivals, early departures, missing punches and unusual overtime all wait here. Approve the computed result, adjust the day, or reject it."
      />

      {locked && (
        <div className="mb-5">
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

      <div className="-mx-4 grid gap-6 border-t border-border px-4 pt-5 sm:-mx-6 sm:px-6 lg:-mx-10 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-0 lg:px-10">
        <aside className="min-w-0 border-b border-border pb-6 lg:-mt-5 lg:border-r lg:border-b-0 lg:pr-6 lg:pt-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="pending-heading" className="text-base font-semibold tracking-tight text-foreground">
              Waiting on review
            </h2>
            <span className="tnum font-mono text-sm font-semibold text-muted-foreground">{pending.length}</span>
          </div>
          {pending.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Oldest first · employee record</p>}

          {pending.length === 0 ? (
            <p className="mt-4 border-t border-border pt-4 text-[13px] leading-relaxed text-muted-foreground">
              No exceptions are waiting for review.
            </p>
          ) : (
            <div className="mt-2 lg:max-h-[calc(100vh-22rem)] lg:overflow-y-auto lg:overscroll-y-contain">
              {pending.map((record) => {
                const isSelected = selected?.id === record.id
                const { calc, employee } = record
                return (
                  <button
                    key={record.id}
                    type="button"
                    onClick={() => setSelectedId(record.id)}
                    aria-pressed={isSelected}
                    className={cn(
                      'w-full border-b border-border border-l-2 px-3 py-3 text-left transition-colors',
                      isSelected
                        ? 'border-l-primary bg-[#eeeeee]'
                        : 'border-l-transparent hover:bg-[#eeeeee]',
                    )}
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground">{employee.name}</span>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                        {clockLabel(calc.effective_clock_in)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {employee.site} · {employee.role}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </aside>

        <section aria-labelledby="selected-heading" className="min-w-0 lg:pl-8">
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

                  <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-5">
                    <Button
                      onClick={() => approve(selected)}
                      disabled={locked || busy || missingPunch}
                      title={
                        missingPunch
                          ? 'Enter the missing time with Adjust before approving'
                          : 'Accept the computed hours for this day'
                      }
                    >
                      {busy ? 'Approving…' : 'Approve'}
                    </Button>
                    <Button variant="outline" onClick={() => setAdjusting(selected)} disabled={locked || busy}>
                      Adjust
                    </Button>
                    <Button variant="danger" onClick={() => setRejecting(selected)} disabled={locked || busy}>
                      Reject
                    </Button>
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
      </div>

      <section aria-labelledby="resolved-heading" className="mt-9">
        <div className="flex items-center justify-between gap-3">
          <h2 id="resolved-heading" className="text-sm font-bold tracking-tight text-foreground">
            Resolved
            <span className="tnum ml-2 font-mono text-xs font-semibold text-muted-foreground">{resolved.length}</span>
          </h2>
        </div>

        {resolved.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-border px-5 py-6 text-center text-[13px] text-muted-foreground">
            No decisions yet. Approved, adjusted and rejected records will be logged here with the manager&apos;s note.
          </p>
        ) : (
          <div className="mt-3 overflow-hidden rounded-xl bg-card">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead>
                  <tr className="border-b border-border bg-white text-left">
                    <th scope="col" className="px-5 py-2 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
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
                    <th scope="col" className="px-5 py-2 text-right text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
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
                        <td className="px-5 py-2.5">
                          <p className="font-semibold whitespace-nowrap text-foreground">{employee.name}</p>
                          <p className="mt-0.5 text-xs whitespace-nowrap text-muted-foreground">{employee.site}</p>
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusPill status={calc.status} />
                        </td>
                        <td className="max-w-[340px] px-3 py-2.5">
                          <p className="text-[13px] leading-relaxed text-foreground">{resolutionTitle(record)}</p>
                          {review?.note && (
                            <p className="mt-1 break-all text-xs leading-relaxed text-muted-foreground italic">“{review.note}”</p>
                          )}
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            {review?.reviewed_by} · {review ? formatTimestamp(review.reviewed_at) : ''}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <span className="font-mono text-[13px] font-semibold tnum">
                            {calc.status === 'rejected' ? '—' : payableLabel(calc.payable_minutes)}
                          </span>
                        </td>
                        <td className="px-5 py-2.5 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={locked}
                            onClick={() => setUndoing(record)}
                            aria-label={`Undo review for ${employee.name}`}
                          >
                            Undo
                          </Button>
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

      <AdjustDialog record={adjusting} onClose={() => setAdjusting(null)} />
      <RejectDialog record={rejecting} onClose={() => setRejecting(null)} />
      <ConfirmDialog
        open={!!undoing}
        onClose={() => setUndoing(null)}
        onConfirm={undo}
        busy={undoBusy}
        title={undoing ? `Clear ${undoing.employee.name}'s review?` : 'Clear review?'}
        description="The day returns to the review queue with its original punches and computed hours."
        confirmLabel="Clear review"
        tone="danger"
      >
        {undoing && undoing.review?.note && (
          <p className="rounded-lg bg-secondary/70 p-3 text-[13px] text-muted-foreground italic">“{undoing.review.note}”</p>
        )}
      </ConfirmDialog>
    </div>
  )
}
