import type { ChannelMember } from './api.ts'

// What the member panel offers, and in what order. A courtesy only: the policies decide (C1).

export type ChannelRights = {
  /** "Agregar personas". */
  canAdd: boolean
  /** Others' roles and removal. */
  canManage: boolean
  /** Ajustes: rename, topic, public or private, archive. */
  canEdit: boolean
  /** "Salir del canal" is shown. */
  canLeave: boolean
  /** I am its only admin: leaving is refused, and the panel says why. */
  lastAdmin: boolean
}

export function channelRights(input: {
  kind: 'public' | 'private' | 'dm'
  archived: boolean
  myRole: 'admin' | 'member'
  /** An active company admin: the channel admin's rights in every public and private channel. */
  companyAdmin: boolean
  /** How many admins the channel has (from its member list; unknown while it loads). */
  adminCount: number | null
}): ChannelRights {
  if (input.kind === 'dm') return { canAdd: false, canManage: false, canEdit: false, canLeave: false, lastAdmin: false }
  const canManage = input.myRole === 'admin' || input.companyAdmin
  return {
    canAdd: !input.archived && (input.kind === 'public' || canManage),
    canManage,
    canEdit: canManage,
    canLeave: true,
    lastAdmin: input.myRole === 'admin' && input.adminCount === 1,
  }
}

export type MemberRow = {
  id: string
  name: string
  username: string | null
  /** Their areas as one line (036), empty when none. */
  areas: string
  avatarUrl: string | null
  role: 'admin' | 'member'
  isMe: boolean
  /** The channel's creator (A8): no Hacer miembro, no Sacar. */
  creator?: boolean
}

/** Admins first, then by name. */
export function sortMembers(rows: MemberRow[], locale: string): MemberRow[] {
  return rows
    .slice()
    .sort((a, b) => (a.role === b.role ? 0 : a.role === 'admin' ? -1 : 1) || a.name.localeCompare(b.name, locale, { sensitivity: 'base' }))
}

export function countAdmins(members: ChannelMember[] | undefined): number | null {
  return members ? members.filter((member) => member.role === 'admin').length : null
}
