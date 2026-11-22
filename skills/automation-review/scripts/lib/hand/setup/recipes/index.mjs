// The closed recipe registry of hand-setup (SPEC-hand-check F1 shape (b); object.copy / object.delete:
// clarified 2026-11-22, runtime REST copies). Reviewed code: each recipe fixes its own REST method, path
// and body source; a setup step only names a recipe and its arguments. An unknown name (including any
// Object.prototype key) is refused.
import { customAppCreate } from './customAppCreate.mjs'
import { customAppDelete } from './customAppDelete.mjs'
import { objectCopy } from './objectCopy.mjs'
import { objectDelete } from './objectDelete.mjs'

const RECIPES = new Map([customAppCreate, customAppDelete, objectCopy, objectDelete].map((r) => [r.name, r]))

export const RECIPE_NAMES = Object.freeze([...RECIPES.keys()])

/** The recipe of that name, or null. */
export const recipeFor = (name) => RECIPES.get(name) ?? null
