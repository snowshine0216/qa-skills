// The closed recipe registry of hand-setup (SPEC-hand-check F1 shape (b)). Reviewed code: each
// recipe fixes its own REST method, path and body source; a setup step only names a recipe and
// its arguments. An unknown name (including any Object.prototype key) is refused.
import { customAppCreate } from './customAppCreate.mjs'
import { customAppDelete } from './customAppDelete.mjs'

const RECIPES = new Map([customAppCreate, customAppDelete].map((r) => [r.name, r]))

export const RECIPE_NAMES = Object.freeze([...RECIPES.keys()])

/** The recipe of that name, or null. */
export const recipeFor = (name) => RECIPES.get(name) ?? null
