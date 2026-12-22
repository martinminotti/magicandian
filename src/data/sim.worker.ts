import { simulate, type PackModel, type SimOptions } from '../domain/simulator'

self.onmessage = (e: MessageEvent<{ id: number; model: PackModel; options: SimOptions }>) => {
  const { id, model, options } = e.data
  self.postMessage({ id, result: simulate(model, options) })
}
