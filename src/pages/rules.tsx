import { useEffect, useState, type ReactNode } from 'react'
import { Pencil, RotateCcw, Save } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorText, InlineNote, Label, inputClass } from '@/components/bits'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Dropdown } from '@/components/ui/dropdown'
import { kamiApi } from '@/lib/api'
import { compactHours, lateCutoffLabel, parseHM, time12 } from '@/lib/format'
import { useAppState } from '@/lib/state'
import type { Policy } from '@/lib/types'

const CLIENT_DEFAULTS: Policy = {
  shift_start: '09:00',
  shift_end: '18:00',
  unpaid_lunch_minutes: 60,
  late_grace_minutes: 10,
  early_grace_minutes: 10,
  ot_start: '18:30',
  ot_increment_minutes: 30,
  ot_rounding: 'down',
  ot_min_qualifying_minutes: 0,
  unusual_ot_threshold_minutes: 120,
}

const BOUNDARIES = [
  '9:10 AM → not late',
  '9:11 AM → 11 min late',
  '6:29 PM → no OT',
  '6:59 PM → 0 OT (29 min forfeited)',
  '7:00 PM → 30 min OT',
  '9:00 PM → 2.5 h OT, flagged',
]

function numberValue(raw: string) {
  return raw === '' ? 0 : Number(raw)
}

function PolicyRow({
  htmlFor,
  label,
  hint,
  description,
  borderBottom = true,
  children,
}: {
  htmlFor: string
  label: string
  hint?: string
  description: string
  borderBottom?: boolean
  children: ReactNode
}) {
  return (
    <div
      className={`grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-center sm:gap-8 ${
        borderBottom ? 'border-b border-border' : ''
      }`}
    >
      <div className="space-y-1">
        <Label htmlFor={htmlFor} hint={hint} hintClassName="sm:translate-x-32">
          {label}
        </Label>
        <p className="text-[13px] leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <div className="w-full sm:justify-self-end">{children}</div>
    </div>
  )
}

function InlineTimeEdit({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const [editing, setEditing] = useState(false)

  if (editing) {
    return (
      <div className="grid w-full grid-cols-[4.5rem_1.0625rem] items-center justify-end gap-4">
        <input
          id={id}
          type="time"
          value={value}
          autoFocus
          onChange={(event) => onChange(event.target.value)}
          onBlur={() => setEditing(false)}
          onClick={(event) => event.currentTarget.showPicker?.()}
          className="rules-time-input w-full border-0 bg-transparent p-0 text-left font-mono text-sm text-muted-foreground focus:outline-none"
        />
        <Pencil
          className="h-3.5 w-[1.0625rem] shrink-0 text-muted-foreground"
          preserveAspectRatio="none"
          aria-hidden="true"
        />
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      aria-label={`Edit ${label}`}
      className="grid w-full grid-cols-[4.5rem_1.0625rem] items-center justify-end gap-4 text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      <span className="w-[4.5rem] text-left font-mono text-muted-foreground">{time12(value).replace(/^(\d):/, '0$1:')}</span>
      <Pencil className="h-3.5 w-[1.0625rem] shrink-0" preserveAspectRatio="none" aria-hidden="true" />
    </button>
  )
}

export default function RulesPage() {
  const { state, applyState } = useAppState()
  const [form, setForm] = useState<Policy | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetting, setResetting] = useState(false)

  useEffect(() => {
    if (state) setForm(state.policy)
  }, [state?.policy])

  if (!state || !form) return null

  const dirty = JSON.stringify(form) !== JSON.stringify(state.policy)
  const locked = state.payroll.submitted
  const total = state.summary.total
  const standardMinutes = Math.max(
    0,
    (parseHM(form.shift_end) ?? 1080) - (parseHM(form.shift_start) ?? 540) - form.unpaid_lunch_minutes,
  )

  const set = <K extends keyof Policy>(key: K, value: Policy[K]) => {
    setForm((current) => (current ? { ...current, [key]: value } : current))
    setError(null)
  }

  async function savePolicy() {
    if (!form) return
    setSaving(true)
    setError(null)
    try {
      const next = await kamiApi.savePolicy(form)
      applyState(next)
      toast.success(`Policy saved — ${total} records recalculated and manager reviews cleared`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the policy.')
    } finally {
      setSaving(false)
    }
  }

  async function resetDemo() {
    setResetting(true)
    try {
      const next = await kamiApi.resetDemo()
      applyState(next)
      setConfirmReset(false)
      toast.success('Demo data reset — back to the original 16 records and client rules')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not reset the demo data.')
    } finally {
      setResetting(false)
    }
  }

  return (
    <div>
      <header className="pt-6 pb-8">
        <h1 className="text-[27px] leading-tight font-semibold tracking-tight text-foreground sm:text-[30px]">Rules &amp; notes</h1>
        <p className="mt-2 text-sm text-muted-foreground">Manage attendance and overtime policy for this workspace.</p>
      </header>

      <section className="mt-4" aria-labelledby="policy-editor-heading">
        <div className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="policy-editor-heading" className="text-lg font-medium tracking-tight text-foreground">
              Details
            </h2>
            <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
              Saving recalculates all {total} records and clears manager reviews.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setForm(CLIENT_DEFAULTS)
                setError(null)
              }}
              disabled={saving || JSON.stringify(form) === JSON.stringify(CLIENT_DEFAULTS)}
              title="Load the client's original rule values into the form"
            >
              Load client defaults
            </Button>
            <Button variant="outline" size="sm" onClick={() => setForm(state.policy)} disabled={!dirty || saving}>
              Discard
            </Button>
            <Button size="sm" onClick={savePolicy} disabled={!dirty || saving || locked}>
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? 'Saving…' : 'Save policy'}
            </Button>
          </div>
        </div>

        {locked && (
          <div className="py-4">
            <InlineNote>Payroll has been sent — reopen the run on the Payroll page to change the policy.</InlineNote>
          </div>
        )}

        <div>
          <PolicyRow htmlFor="shift-start" label="Shift start" description="Scheduled start of the paid day.">
            <InlineTimeEdit
              id="shift-start"
              label="shift start"
              value={form.shift_start}
              onChange={(value) => set('shift_start', value)}
            />
          </PolicyRow>
          <PolicyRow htmlFor="shift-end" label="Shift end" description="Scheduled end; leaving earlier is an early out.">
            <InlineTimeEdit
              id="shift-end"
              label="shift end"
              value={form.shift_end}
              onChange={(value) => set('shift_end', value)}
            />
          </PolicyRow>
          <PolicyRow htmlFor="lunch" label="Unpaid lunch" hint="minutes" description="Fixed deduction from the shift length.">
            <input
              id="lunch"
              type="number"
              value={form.unpaid_lunch_minutes}
              min={0}
              max={240}
              onChange={(event) => set('unpaid_lunch_minutes', numberValue(event.target.value))}
              className="rules-minute-input ml-auto block text-left font-mono text-sm text-muted-foreground tnum"
            />
          </PolicyRow>
          <PolicyRow
            htmlFor="late-grace"
            label="Late grace"
            hint="minutes"
            description={`Arrivals after ${lateCutoffLabel(form)} are late — then the full lateness is deducted.`}
          >
            <input
              id="late-grace"
              type="number"
              value={form.late_grace_minutes}
              min={0}
              max={120}
              onChange={(event) => set('late_grace_minutes', numberValue(event.target.value))}
              className="rules-minute-input ml-auto block text-left font-mono text-sm text-muted-foreground tnum"
            />
          </PolicyRow>
          <PolicyRow
            htmlFor="early-grace"
            label="Early-out grace"
            hint="minutes"
            description={`Leaving earlier than ${time12(form.shift_end)} minus this grace is deducted in full.`}
          >
            <input
              id="early-grace"
              type="number"
              value={form.early_grace_minutes}
              min={0}
              max={120}
              onChange={(event) => set('early_grace_minutes', numberValue(event.target.value))}
              className="rules-minute-input ml-auto block text-left font-mono text-sm text-muted-foreground tnum"
            />
          </PolicyRow>
          <PolicyRow htmlFor="ot-start" label="Overtime starts" description="Time worked before this is not overtime and not extra pay.">
            <InlineTimeEdit
              id="ot-start"
              label="overtime start"
              value={form.ot_start}
              onChange={(value) => set('ot_start', value)}
            />
          </PolicyRow>
          <PolicyRow htmlFor="ot-rounding" label="OT rounding" description="The client’s rule is down to 30-minute blocks.">
            <Dropdown<Policy['ot_rounding']>
              id="ot-rounding"
              ariaLabel="OT rounding"
              value={form.ot_rounding}
              onChange={(value) => set('ot_rounding', value)}
              className="w-full"
              buttonClassName={`${inputClass} pr-9`}
              options={[
                { value: 'down', label: 'Down to the nearest block' },
                { value: 'up', label: 'Up to the nearest block' },
                { value: 'nearest', label: 'Nearest block' },
              ]}
            />
          </PolicyRow>
          <PolicyRow htmlFor="ot-increment" label="OT block size" description="Increment used when rounding overtime.">
            <Dropdown<number>
              id="ot-increment"
              ariaLabel="OT block size"
              value={form.ot_increment_minutes}
              onChange={(value) => set('ot_increment_minutes', value)}
              className="w-full"
              buttonClassName={`${inputClass} pr-9`}
              options={[15, 30, 45, 60, 90, 120].map((value) => ({
                value,
                label: `${value} minutes`,
              }))}
            />
          </PolicyRow>
          <PolicyRow
            htmlFor="ot-min"
            label="Minimum qualifying OT"
            hint="minutes"
            description="Raw OT below this earns nothing. 0 means any overtime after the start time qualifies."
          >
            <input
              id="ot-min"
              type="number"
              value={form.ot_min_qualifying_minutes}
              min={0}
              max={240}
              onChange={(event) => set('ot_min_qualifying_minutes', numberValue(event.target.value))}
              className="rules-minute-input ml-auto block text-left font-mono text-sm text-muted-foreground tnum"
            />
          </PolicyRow>
          <PolicyRow
            htmlFor="unusual-ot"
            label="Unusual OT threshold"
            hint="minutes"
            description={`Rounded OT at or above ${compactHours(form.unusual_ot_threshold_minutes)} h is flagged for manager review.`}
            borderBottom={false}
          >
            <input
              id="unusual-ot"
              type="number"
              value={form.unusual_ot_threshold_minutes}
              min={0}
              max={720}
              onChange={(event) => set('unusual_ot_threshold_minutes', numberValue(event.target.value))}
              className="rules-minute-input ml-auto block text-left font-mono text-sm text-muted-foreground tnum"
            />
          </PolicyRow>
        </div>

        {error && <div className="pt-4"><ErrorText>{error}</ErrorText></div>}
        {dirty && !error && (
          <p className="pt-4 text-xs font-medium text-warning-ink">
            Unsaved changes — save to recalculate all {total} records{locked ? ' (reopen the payroll run first)' : ''}.
          </p>
        )}
      </section>

      <section className="mt-12 pt-8" aria-labelledby="math-heading">
          <h2 id="math-heading" className="text-[15px] font-medium tracking-tight text-foreground">
            How the numbers are built
          </h2>
          <div className="mt-2 py-2 font-mono text-[13px] font-medium text-foreground">
            Payable = ({(standardMinutes / 60).toFixed(2)} − late − early out) + OT
          </div>
          <p className="mt-3 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
            Late and early-out minutes are only deducted once the grace is exceeded — then the whole gap from the scheduled time is deducted.
            Overtime is measured from {time12(form.ot_start)} and rounded before it is added.
          </p>

          <ul className="mt-4 space-y-3 text-[13px] leading-relaxed">
            <li>
              <span className="font-semibold text-foreground">Maria — 9:07 → 6:45 PM.</span>{' '}
              <span className="text-muted-foreground">
                7 min is inside the grace (not late); 15 min past 6:30 PM rounds down to 0 OT →{' '}
                <span className="font-mono font-semibold text-foreground">8.00 hrs</span>.
              </span>
            </li>
            <li>
              <span className="font-semibold text-foreground">John — 9:14 → 7:12 PM.</span>{' '}
              <span className="text-muted-foreground">
                14 min late (past 9:10, so all 14 are deducted) and 42 min past 6:30 PM → 30 min OT → 7.77 + 0.50 ={' '}
                <span className="font-mono font-semibold text-foreground">8.27 hrs</span>.
              </span>
            </li>
            <li>
              <span className="font-semibold text-foreground">Anna — 8:55 → no clock-out.</span>{' '}
              <span className="text-muted-foreground">
                Missing punch → <span className="font-semibold text-foreground">Pending</span> until a manager enters the time or rejects
                the day.
              </span>
            </li>
          </ul>

          <p className="mt-5 text-[13px] font-semibold text-foreground">Boundary checks</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {BOUNDARIES.map((item) => (
              <span key={item} className="border border-border bg-white px-2.5 py-1.5 font-mono text-[11px] text-secondary-foreground">
                {item}
              </span>
            ))}
          </div>
      </section>

      <section className="mt-12 pt-8" aria-labelledby="about-heading">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 id="about-heading" className="text-[15px] font-medium tracking-tight text-foreground">
                About this prototype
              </h2>
              <p className="mt-1 text-[13px] text-muted-foreground">Single manager desk, no login, seeded demo data.</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setConfirmReset(true)}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset demo data
            </Button>
          </div>
          <p className="mt-3 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
            Express API with a SQLite database behind a React front end. Sixteen sample attendance records for{' '}
            <span className="font-semibold text-foreground">Tue, Dec 22, 2026</span> across three sites, the client&apos;s rules in a
            single policy record, manager decisions logged per day, and a locked payroll snapshot with CSV export. Resetting restores
            the original records, policy and empty review queue.
          </p>
      </section>

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={resetDemo}
        busy={resetting}
        tone="danger"
        title="Reset the demo data?"
        description="All punch edits, manager decisions, policy changes and any sent payroll snapshot are discarded. The original 16 records and client rules are restored."
        confirmLabel="Reset demo data"
      />
    </div>
  )
}
