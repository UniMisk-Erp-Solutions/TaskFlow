import { designFor } from './components/StickFigure';

/**
 * Every person's own colour, fixed when their account is made: it comes from the stick figure they were given at
 * sign-up (or, until that is stored, from their account id), so it never changes and is the same on every screen.
 * Only the theme's own colours are used (lime, lavender, sky): never green, yellow, pink or red, which are kept for
 * statuses such as completed, waiting, overdue or rejected.
 */
export const PERSON_TONES = ['lime', 'lavender', 'sky'];

/** `person` is a profile (`{ id, stick_figure }`) or just an id. */
export function personTone(person) {
  if (!person) return PERSON_TONES[0];
  const profile = typeof person === 'object' ? person : { id: String(person) };
  return PERSON_TONES[designFor(profile) % PERSON_TONES.length];
}
