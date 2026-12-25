import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { toast } from 'sonner'
import { Banner, ExceptionChip, InlineNote, PageHeader, StatusPill, timeInputClass } from '@/components/bits'
import { TableDetailPanel, TableDetailRow, TableToolbar } from '@/components/table-layout'
import { Button } from '@/components/ui/button'
import { Dropdown } from '@/components/ui/dropdown'
import { kamiApi } from '@/lib/api'
import { cn, decimalHours, formatWorkDate, minutesLabel, payableLabel, time12 } from '@/lib/format'
import { useAppState } from '@/lib/state'
import type { AttendanceRecord, RecordStatus } from '@/lib/types'

export default function AttendancePage() {
  const { state, applyState, refresh } = useAppState()
  const [savingId, setSavingId] = useState<number | null>(null)
  const [selectedRecordId, setSelectedRecordId] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | RecordStatus>('all')
  if (!state) return null

  const locked = state.payroll.submitted
  const { records, policy, summary, work_date } = state
  const searchTerm = query.trim().toLowerCase()
  const filteredRecords = records.filter((record) => {
    const matchesStatus = statusFilter === 'all' || record.calc.status === statusFilter
    const searchable = [
      record.employee.name,
      record.employee.code,
      record.employee.role,
      record.employee.site,
      record.calc.status,
      ...record.calc.exceptions.map((flag) => flag.label),
    ]
      .join(' ')
      .toLowerCase()
    return matchesStatus && (!searchTerm || searchable.includes(searchTerm))
  })
  const selectedRecord = filteredRecords.find((record) => record.id === selectedRecordId) ?? filteredRecords[0] ?? null
  const showManagerNote = selectedRecord
    ? selectedRecord.review?.action === 'adjusted' || selectedRecord.review?.action === 'rejected'
    : statusFilter === 'all' || statusFilter === 'adjusted' || statusFilter === 'rejected'

  async function editPunch(record: AttendanceRecord, field: 'clock_in' | 'clock_out', value: string) {
    setSavingId(record.id)
    try {
      const next = await kamiApi.updatePunch(record.id, { [field]: value === '' ? null : value })
      applyState(next)
      const hadReview = !!record.review
      toast.success(
        hadReview
          ? `${record.employee.name}: punch updated, previous review cleared`
          : `${record.employee.name}: punch updated — rules recalculated`,
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save the punch.')
      refresh()
    } finally {
      setSavingId(null)
    }
  }

  const flagged = summary.counts.needs_review

  return (
    <div>
      <PageHeader
        eyebrow={`Attendance input · ${formatWorkDate(work_date)}`}
        title="Raw KAMI punches, recalculated live."
        description="Sixteen sample clock-in and clock-out records across three sites. Change any time and the rules run again immediately."
      />

      {locked && (
        <div className="mb-4">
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
            This register has been sent to KAMI Payroll, so punches are locked. Reopen the run on the Payroll page to edit.
          </Banner>
        </div>
      )}

      <div className="mb-4">
        <InlineNote>
          Editing a punch saves it as the source time for that day and clears any manager review on the day. Missing punches can be left blank —
          the day stays <span className="font-semibold text-foreground">Pending</span> until resolved in the review queue.
        </InlineNote>
      </div>

      <section aria-label="Attendance records">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 overflow-hidden bg-card">
            <TableToolbar query={query} onQueryChange={setQuery} placeholder="Search attendance">
              <Dropdown<'all' | RecordStatus>
                ariaLabel="Filter attendance by status"
                value={statusFilter}
                onChange={setStatusFilter}
                className="w-44 shrink-0"
                options={[
                  { value: 'all', label: 'All statuses' },
                  { value: 'needs_review', label: 'Needs review' },
                  { value: 'clean', label: 'Clean' },
                  { value: 'approved', label: 'Approved' },
                  { value: 'adjusted', label: 'Adjusted' },
                  { value: 'rejected', label: 'Rejected' },
                ]}
              />
            </TableToolbar>
            <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-sm">
            <thead>
              <tr className="border-b border-border bg-white text-left">
                <th scope="col" className="px-5 py-2 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  Employee
                </th>
                <th scope="col" className="px-3 py-2 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  Clock in
                </th>
                <th scope="col" className="px-3 py-2 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  Clock out
                </th>
                <th scope="col" className="px-3 py-2 text-right text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  Late
                </th>
                <th scope="col" className="px-3 py-2 text-right text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  OT
                </th>
                <th scope="col" className="px-3 py-2 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  Exceptions
                </th>
                <th scope="col" className="px-3 py-2 text-right text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  Payable
                </th>
                <th scope="col" className="px-5 py-2 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-sm text-muted-foreground">
                    No attendance records match these filters.
                  </td>
                </tr>
              ) : filteredRecords.map((record) => {
                const { calc, employee, review } = record
                const saving = savingId === record.id
                const disabled = locked || saving
                const adjustedIn = review?.action === 'adjusted' ? review.adjusted_clock_in : null
                const adjustedOut = review?.action === 'adjusted' ? review.adjusted_clock_out : null
                const rejected = calc.status === 'rejected'

                const otTitle =
                  calc.ot_raw_minutes > 0
                    ? calc.ot_minutes === 0
                      ? `${calc.ot_raw_minutes} min after ${time12(policy.ot_start)} forfeited — rounds to 0 under the current OT rule.`
                      : `${calc.ot_raw_minutes} min after ${time12(policy.ot_start)} raw${calc.ot_forfeited_minutes > 0 ? `, ${calc.ot_forfeited_minutes} min forfeited` : ''}.`
                    : undefined

                return (
                  <tr
                    key={record.id}
                    tabIndex={0}
                    aria-selected={selectedRecord?.id === record.id}
                    onClick={() => setSelectedRecordId(record.id)}
                    onKeyDown={(event) => {
                      if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                        event.preventDefault()
                        setSelectedRecordId(record.id)
                      }
                    }}
                    className={cn(
                      'align-top border-b border-border transition-colors hover:bg-[#eeeeee] hover:border-foreground/35',
                      selectedRecord?.id === record.id && 'bg-[#eeeeee] hover:bg-[#eeeeee]',
                      saving && 'opacity-60',
                    )}
                  >
                    <td className="px-5 py-2">
                      <p className="font-semibold whitespace-nowrap text-foreground">{employee.name}</p>
                      <p className="mt-0.5 max-w-[190px] text-xs text-muted-foreground">
                        {employee.site} · {employee.role}
                      </p>
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="time"
                        value={record.clock_in ?? ''}
                        disabled={disabled}
                        aria-label={`Clock in for ${employee.name}`}
                        onChange={(event) => editPunch(record, 'clock_in', event.target.value)}
                        onClick={(event) => event.currentTarget.showPicker?.()}
                        className={timeInputClass}
                      />
                      {adjustedIn && adjustedIn !== record.clock_in && (
                        <p className="mt-1 text-[11px] text-muted-foreground">adjusted to {time12(adjustedIn)}</p>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="time"
                        value={record.clock_out ?? ''}
                        disabled={disabled}
                        aria-label={`Clock out for ${employee.name}`}
                        onChange={(event) => editPunch(record, 'clock_out', event.target.value)}
                        onClick={(event) => event.currentTarget.showPicker?.()}
                        className={timeInputClass}
                      />
                      {adjustedOut && adjustedOut !== record.clock_out && (
                        <p className="mt-1 text-[11px] text-muted-foreground">adjusted to {time12(adjustedOut)}</p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span
                        className={cn(
                          'font-mono text-[13px] whitespace-nowrap tnum',
                          calc.late_minutes > 0 ? 'font-semibold text-warning-ink' : 'text-muted-foreground/60',
                        )}
                      >
                        {calc.late_minutes > 0 ? minutesLabel(calc.late_minutes) : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span
                        title={otTitle}
                        className={cn(
                          'font-mono text-[13px] whitespace-nowrap tnum',
                          calc.ot_minutes > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground/60',
                        )}
                      >
                        {calc.ot_minutes > 0 ? minutesLabel(calc.ot_minutes) : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {calc.exceptions.length > 0 ? (
                        <div className="flex max-w-[200px] flex-wrap gap-1">
                          {calc.exceptions.map((flag) => (
                            <ExceptionChip key={flag.code} flag={flag} />
                          ))}
                        </div>
                      ) : (
                        <span className="text-muted-foreground/60">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span
                        className={cn(
                          'font-mono text-[13px] font-semibold whitespace-nowrap tnum',
                          calc.payable_minutes == null ? 'font-normal text-warning-ink' : 'text-foreground',
                        )}
                      >
                        {rejected ? '—' : payableLabel(calc.payable_minutes)}
                      </span>
                    </td>
                    <td className="px-5 py-2">
                      <StatusPill status={calc.status} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-2 border-t border-border bg-white px-5 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            Showing {filteredRecords.length} of {records.length} ·{' '}
            <span className="font-semibold text-foreground">{summary.counts.clean}</span> clean ·{' '}
            <span className="font-semibold text-foreground">{flagged}</span> need review ·{' '}
            <span className="font-semibold text-foreground">{summary.counts.approved + summary.counts.adjusted}</span> resolved ·{' '}
            <span className="font-semibold text-foreground">{summary.counts.rejected}</span> rejected
          </p>
          <p className="font-mono tnum">
            Register preview: {decimalHours(state.payroll.live.totals.payable_minutes)} hrs
            {state.payroll.live.totals.pending_count > 0
              ? ` · ${state.payroll.live.totals.pending_count} day${state.payroll.live.totals.pending_count === 1 ? '' : 's'} pending review`
              : ''}
          </p>
        </div>
          </div>
          <TableDetailPanel
            title={selectedRecord?.employee.name ?? 'Attendance details'}
            subtitle={
              selectedRecord
                ? `${selectedRecord.employee.code} · ${selectedRecord.employee.site} · ${formatWorkDate(selectedRecord.work_date)}`
                : 'No matching attendance records'
            }
            badge={selectedRecord ? <StatusPill status={selectedRecord.calc.status} /> : undefined}
          >
            <TableDetailRow label="Clock in">
              {selectedRecord
                ? selectedRecord.calc.effective_clock_in
                  ? time12(selectedRecord.calc.effective_clock_in)
                  : '—'
                : ''}
            </TableDetailRow>
            <TableDetailRow label="Clock out">
              {selectedRecord
                ? selectedRecord.calc.effective_clock_out
                  ? time12(selectedRecord.calc.effective_clock_out)
                  : '—'
                : ''}
            </TableDetailRow>
            <TableDetailRow label="Late">{selectedRecord ? minutesLabel(selectedRecord.calc.late_minutes) : ''}</TableDetailRow>
            <TableDetailRow label="Early out">{selectedRecord ? minutesLabel(selectedRecord.calc.early_minutes) : ''}</TableDetailRow>
            <TableDetailRow label="Overtime">{selectedRecord ? minutesLabel(selectedRecord.calc.ot_minutes) : ''}</TableDetailRow>
            <TableDetailRow label="Payable">{selectedRecord ? payableLabel(selectedRecord.calc.payable_minutes) : ''}</TableDetailRow>
            <TableDetailRow label="Exceptions">
              {selectedRecord
                ? selectedRecord.calc.exceptions.length
                  ? selectedRecord.calc.exceptions.map((flag) => flag.label).join(', ')
                  : 'None'
                : ''}
            </TableDetailRow>
            {showManagerNote && <TableDetailRow label="Manager note">{selectedRecord?.review?.note ?? ''}</TableDetailRow>}
          </TableDetailPanel>
        </div>
      </section>
    </div>
  )
}
