import { crashTest, type Step } from './session'

const phases = ['Configure', 'Run', 'Bottleneck', 'Optimize', 'Compare'] as const
const phaseOf: Readonly<Record<Step, number>> = {
  configure: 0, running: 1, bottlenecks: 2, proposal: 3, replaying: 3, replayed: 3, compare: 4,
}

/** Shows where the experiment is. Finished steps can be reopened. */
export function Stepper({ step, hasResult }: { step: Step; hasResult: boolean }) {
  const current = phaseOf[step]
  const open: readonly (() => void)[] = [
    () => crashTest.edit(crashTest.getState().draft),
    () => crashTest.run(),
    () => crashTest.showBottlenecks(),
    () => crashTest.optimize(),
    () => crashTest.compare(),
  ]
  return (
    <ol className="grid grid-cols-5 gap-1.5" aria-label="Crash Test steps">
      {phases.map((phase, index) => (
        <li key={phase}>
          <button
            type="button" disabled={index === current || (index > 1 && !hasResult) || (index === 1 && step === 'configure')}
            aria-current={index === current ? 'step' : undefined} onClick={open[index]}
            className={`w-full border-t-2 pt-1.5 text-left text-xs transition-colors sm:text-sm in-data-presenting:text-base! ${index <= current ? 'border-accent' : 'border-line-strong'} ${index === current ? 'font-semibold text-ink' : 'text-soft enabled:hover:text-ink'}`}
          >
            {phase}
          </button>
        </li>
      ))}
    </ol>
  )
}
