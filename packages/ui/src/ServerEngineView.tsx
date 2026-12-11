import type { EngineSettingsView } from '@octo/application'
import {
  DEFAULT_TIER_SETTINGS,
  type EngineSettings,
  MIN_CONTEXT_WINDOW,
  MODEL_EFFORTS,
  MODEL_TASKS,
  MODEL_TIERS,
  type ModelEffort,
  type ModelTier,
  type TierChoice,
} from '@octo/domain'
import { useEffect, useId, useState } from 'react'
import type { ErrorCode, OctoApi } from './api.ts'
import { Failure } from './Failure.tsx'
import { messages } from './messages.ts'

const text = messages.serverEngine
const NONE = ''
/** What a window is when nothing was saved yet: a common size, changed before saving. */
const STARTING_WINDOW = 128_000
const WINDOW_STEP = 1000

type Props = { api: Pick<OctoApi, 'engineSettings' | 'saveEngineSettings'> }

const startingSettings = (models: readonly string[]): EngineSettings => ({
  standard: { model: models[0] ?? NONE, effort: null },
  strong: null,
  contextWindow: STARTING_WINDOW,
  prices: {},
  tasks: { ...DEFAULT_TIER_SETTINGS },
})

const effortOf = (value: string): ModelEffort | null =>
  MODEL_EFFORTS.find((effort) => effort === value) ?? null

type TierProps = {
  label: string
  choice: TierChoice | null
  models: readonly string[]
  disabled: boolean
  /** Only the strong tier can be left as the standard one. */
  optional: boolean
  onChange: (choice: TierChoice | null) => void
}

function TierFields({ label, choice, models, disabled, optional, onChange }: TierProps) {
  // A model kept that the provider no longer lists is still shown, to be seen and changed.
  const listed = choice && !models.includes(choice.model) ? [choice.model, ...models] : models
  return (
    <fieldset className="engine-tier" aria-label={label}>
      <label className="list-row">
        <span className="list-row-text">
          <strong>{label}</strong> · {text.model}
        </span>
        <select
          aria-label={text.model}
          disabled={disabled}
          value={choice?.model ?? NONE}
          onChange={(event) => {
            const model = event.target.value
            onChange(model === NONE ? null : { model, effort: choice?.effort ?? null })
          }}
        >
          <option value={NONE} disabled={!optional}>
            {optional ? text.strongNone : text.chooseModel}
          </option>
          {listed.map((model) => (
            <option key={model} value={model}>
              {model}
            </option>
          ))}
        </select>
      </label>
      {choice && (
        <label className="list-row">
          <span className="list-row-text">
            <strong>{label}</strong> · {text.effort}
          </span>
          <select
            aria-label={text.effort}
            disabled={disabled}
            value={choice.effort ?? NONE}
            onChange={(event) => onChange({ ...choice, effort: effortOf(event.target.value) })}
          >
            <option value={NONE}>{text.effortNone}</option>
            {MODEL_EFFORTS.map((effort) => (
              <option key={effort} value={effort}>
                {text.efforts[effort]}
              </option>
            ))}
          </select>
        </label>
      )}
    </fieldset>
  )
}

/**
 * The model of the server engine: a model and an effort for each tier, the window, the tier of
 * each task. The menu is what the provider serves; the server checks it again before keeping.
 */
export function ServerEngineView({ api }: Props) {
  const [view, setView] = useState<EngineSettingsView | null>(null)
  const [settings, setSettings] = useState<EngineSettings | null>(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<ErrorCode | null>(null)
  const formId = useId()

  useEffect(() => {
    let current = true
    void api.engineSettings?.().then((result) => {
      if (!current) return
      if (!result.ok) return setError(result.code)
      setView(result.value)
      setSettings(result.value.settings ?? startingSettings(result.value.models))
    })
    return () => {
      current = false
    }
  }, [api])

  async function save() {
    if (!settings) return
    setError(null)
    setSaved(false)
    const result = await api.saveEngineSettings?.(settings)
    if (!result) return
    if (!result.ok) return setError(result.code)
    setView(result.value)
    setSettings(result.value.settings)
    setSaved(true)
  }

  const change = (next: Partial<EngineSettings>) => {
    setSaved(false)
    setSettings((current) => (current ? { ...current, ...next } : current))
  }
  const locked = !view?.editable || !view.reachable
  return (
    <section className="panel" aria-label={text.title}>
      <div className="title-row">
        <div>
          <h3>{text.title}</h3>
          <p className="hint">{text.intro}</p>
        </div>
        {view && !locked && (
          <div className="actions">
            <span className="hint">{saved ? text.saved : ''}</span>
            <button type="submit" form={formId} className="primary">
              {text.save}
            </button>
          </div>
        )}
      </div>
      {error && <Failure code={error} />}
      {view && !view.editable && <p className="hint">{text.readOnly}</p>}
      {view && !view.reachable && (
        <p className="warning" role="status">
          {text.unreachable}
        </p>
      )}
      {view && view.settings === null && <p className="hint">{text.notSet}</p>}
      {settings && view && (
        <form
          id={formId}
          className="panel model-tasks"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <TierFields
            label={text.standard}
            choice={settings.standard}
            models={view.models}
            disabled={locked}
            optional={false}
            onChange={(choice) => choice && change({ standard: choice })}
          />
          <TierFields
            label={text.strong}
            choice={settings.strong}
            models={view.models}
            disabled={locked}
            optional
            onChange={(choice) => change({ strong: choice })}
          />
          <label className="list-row">
            <strong className="list-row-text">{text.window}</strong>
            <input
              className="engine-window"
              type="number"
              min={MIN_CONTEXT_WINDOW}
              step={WINDOW_STEP}
              disabled={locked}
              // An emptied field stays empty: a zero shown there ends up in front of what is typed.
              value={settings.contextWindow === 0 ? '' : settings.contextWindow}
              onChange={(event) => change({ contextWindow: Number(event.target.value) })}
            />
          </label>
          {MODEL_TASKS.map((task) => (
            <label key={task} className="list-row">
              <span className="list-row-text">{text.task[task]}</span>
              <select
                disabled={locked}
                value={settings.tasks[task]}
                onChange={(event) =>
                  change({
                    tasks: { ...settings.tasks, [task]: event.target.value as ModelTier },
                  })
                }
              >
                {MODEL_TIERS.map((tier) => (
                  <option key={tier} value={tier}>
                    {text.tiers[tier]}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </form>
      )}
    </section>
  )
}
