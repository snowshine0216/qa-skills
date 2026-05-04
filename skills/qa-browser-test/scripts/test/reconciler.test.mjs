import { describe, it } from 'vitest'
describe('reconciler', () => {
  it.todo('cold run with no objects/ or scenarios/ is a no-op')
  it.todo('synthesizes object_end events for objects/<name>/result.json without prior end event')
  it.todo('synthesizes scenario_end events for scenarios/<id>/result.json without prior end event')
  it.todo('mirrors errors[] from result.json into objects_to_create.json[].errors')
  it.todo('updates objects_to_create.json[].status from result.json.status')
  it.todo('recomputes task.json.stages.object_creation.items_completed/items_pending')
  it.todo('recomputes task.json.scenarios[] from scenarios/<id>/result.json')
  it.todo('is idempotent: second call with same disk state changes nothing')
  it.todo('leaves status:in_progress when result.json absent but object_start event present')
})
