import { REACTION_GLYPHS, reactionNameKey } from '@/lib/format.ts'
import { cx } from '@/lib/cx.ts'
import { useT } from '@/lib/i18n/index.ts'
import type { Reaction } from '../api.ts'

type ReactionsProps = {
  reactions: Reaction[]
  myId: string | null
  /** Who reacted, as one line ("Tú, Beto"): from the directory, stable. */
  peopleOf: (ids: string[]) => string
  /** Pressing a chip adds mine or takes it back; absent where I may not write (the chips only show). */
  onToggle?: (emoji: Reaction['emoji']) => void
}

/**
 * A message's reactions (M9): one chip per emoji in use, its count, mine pressed (`aria-pressed`, a
 * stronger border: never colour alone). Drawn at 28 px, touched at 44 (the hit area around it).
 */
export function Reactions({ reactions, myId, peopleOf, onToggle }: ReactionsProps) {
  const t = useT()
  return (
    <ul className="mt-1 flex flex-wrap gap-1.5">
      {reactions.map((reaction) => {
        const mine = myId !== null && reaction.users.includes(myId)
        const people = peopleOf(reaction.users)
        const label = t('reactions.chip', { name: `${REACTION_GLYPHS[reaction.emoji]} ${t(reactionNameKey(reaction.emoji))}`, count: reaction.users.length, people })
        const look = cx(
          'relative inline-flex h-7 items-center gap-1 rounded-full border px-2 text-small tabular-nums',
          mine ? 'border-action bg-surface-selected' : 'border-divider bg-surface-soft',
        )
        return (
          <li key={reaction.emoji}>
            {onToggle ? (
              <button
                type="button"
                aria-pressed={mine}
                aria-label={label}
                title={people}
                onClick={() => onToggle(reaction.emoji)}
                className={cx(look, "before:absolute before:-inset-2 before:content-[''] hover:bg-surface-hover")}
              >
                <span aria-hidden="true">{REACTION_GLYPHS[reaction.emoji]}</span>
                <span aria-hidden="true">{reaction.users.length}</span>
              </button>
            ) : (
              <span role="img" aria-label={label} title={people} className={look}>
                <span aria-hidden="true">{REACTION_GLYPHS[reaction.emoji]}</span>
                <span aria-hidden="true">{reaction.users.length}</span>
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
