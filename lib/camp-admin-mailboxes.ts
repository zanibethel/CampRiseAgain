export const campSharedBoxes = ["info", "volunteer", "forms"] as const;
export type CampSharedBox = typeof campSharedBoxes[number];
export type CampMailbox = { kind: "shared"; id: CampSharedBox } | { kind: "custom"; id: string };
export type CampMailboxGuard = { busy: boolean; dirty: boolean };
export const clearCampMailboxGuard: CampMailboxGuard = { busy: false, dirty: false };

export function resolveCampMailbox(value: string, allowedAliases: readonly string[]): CampMailbox | null {
  const [kind,id,extra] = value.split(":");
  if (!id || extra !== undefined) return null;
  if (kind === "shared" && campSharedBoxes.some(box=>box === id)) return {kind,id:id as CampSharedBox};
  if (kind === "custom" && allowedAliases.includes(id)) return {kind,id};
  return null;
}
