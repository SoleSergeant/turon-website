/**
 * Committee preferences on the delegate form: up to three different committees,
 * but never more than there are. With 2 committees only two are asked for; with none
 * the form can't go on (committees are added in Admin → Committees first).
 */
export const neededPreferences = (committeeCount: number) => Math.max(0, Math.min(3, committeeCount));
