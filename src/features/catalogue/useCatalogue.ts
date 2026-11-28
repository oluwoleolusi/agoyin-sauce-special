import { useEffect, useState } from 'react'
import { loadCatalogue } from './catalogue-api'
import type { Catalogue } from './types'

type State =
  | { status: 'loading'; catalogue: null; error: null }
  | { status: 'ready'; catalogue: Catalogue; error: null }
  | { status: 'error'; catalogue: null; error: string }

export function useCatalogue(): State & { retry: () => void } {
  const [state, setState] = useState<State>({ status: 'loading', catalogue: null, error: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    loadCatalogue({ refresh: attempt > 0 })
      .then((catalogue) => {
        if (active) setState({ status: 'ready', catalogue, error: null })
      })
      .catch((error: unknown) => {
        if (active) {
          setState({
            status: 'error',
            catalogue: null,
            error: error instanceof Error ? error.message : 'Could not load products',
          })
        }
      })
    return () => {
      active = false
    }
  }, [attempt])

  return {
    ...state,
    retry: () => {
      setState({ status: 'loading', catalogue: null, error: null })
      setAttempt((n) => n + 1)
    },
  }
}
