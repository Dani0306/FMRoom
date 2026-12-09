# 021 — Edit and delete

## Goal

A message has actions:

- **Editar,** on my own: the composer takes the text, Enter saves, Escape cancels.
- **Eliminar:** my own, or any as the channel's admin. It asks once.
- **Copiar texto.**

They open from a "…" on the message (mouse and keyboard) and from a long press (phone). An edit and a delete show in every open app at once, and a deleted last message leaves the sidebar's preview.

## Feature

**M4 — Edit and delete.** Done when:

- an edit and a delete made in one browser appear in the second within a second;
- the deleted message's files are gone from storage;
- another member has no Edit on a message that is not theirs.

**The files part moves to M6,** which is when messages first have files. M6's Done when gains "a deleted message's files are gone from storage (from M4)". This changes `CLAUDE.md`, as A5 and A6 did, and I'll do it only with your approval of this prompt.

## Docs read

- **The installed Base UI 1.9 Menu:**
  - `Menu.Root` takes `open` and `onOpenChange`;
  - `Menu.Positioner` takes an `anchor`: an element, or a virtual one at a point.
  - So one menu can serve every message, opened from code.
- **Its ContextMenu** opens on right click or a long press of 500 ms. Rejected:
  - it must wrap the list, which puts the menu's code in the first screen;
  - it takes over the right click, so the browser's own "copy link" on a link is lost on a desktop.
- **What M1 already enforces:**
  - only the author edits (the guard), and an empty edit is refused (`22023`);
  - deleting stamps `deleted_at` with the database's clock and empties the body;
  - the author or the channel's admin deletes, a company admin only as a member, and in a direct message only one's own;
  - a deleted message cannot change;
  - `message_updated` carries the whole message.
- **The gap:** nothing stops an edit or a delete in an archived channel, which C5 made read-only.

## Code inspected

- **`MessageRow`:**
  - memoized, already shows "(editado)" and "Mensaje eliminado";
  - its props must stay stable (budget 9).
- **The conversation's cache:**
  - `applyMessage()` replaces a message by id in the conversation;
  - the `message_updated` listener calls it.
  - The sidebar row is not updated, so a deleted last message stays as the preview in the other person's sidebar until the next refetch. That is a message that was deleted still showing.
- **`Composer`:** a draft per channel, Enter versus Shift+Enter, the phone's Enter, and its height.
- **The channel page** knows my channel role, my company role, and whether the channel is archived.
- **`components/ui/Menu.tsx`:** trigger-based only.

## Decisions and assumptions

**Actions are decided in one place:** `messageActions(message, { myId, canModerate, readOnly })` in `features/messages/actions.ts`.
- **Copiar texto:** any sent message that is not deleted.
- **Editar:** mine, sent, not deleted, not read-only.
- **Eliminar:** mine or `canModerate`, sent, not deleted, not read-only.
  - `canModerate` is my channel role `admin`, or active company admin, never in a direct message.
  - Read-only means archived.
- A message still sending or not sent has its own Reintentar and Descartar, and no actions.

**One menu for the whole conversation.** The design system's `Menu` gains a controlled form (`open`, `onOpenChange`, `anchor`, no trigger), shown on `/design-system`.
- The conversation's menu and the delete dialog live in a lazy chunk (`message-actions.tsx`).
- It is preloaded when the conversation is idle, so the first press is instant.
- The first screen gains only the "…" button and the long-press hook.

**The "…" button** ("Acciones del mensaje"):
- At the row's top right, shown on hover or focus.
- Hidden on a touch screen (`pointer-coarse`), where the long press is the way in.
- It is in the keyboard's tab order. Its menu opens with Enter, and Escape returns the focus to it.

**Long press** (`useLongPress`, on the list, not per row):
- a touch held 500 ms without moving more than 10 px finds its row (`data-message-id`) and opens the menu anchored to the row;
- the browser's own callout and selection on a message are turned off on touch screens (a `no-callout` utility in `globals.css`), which is why "Copiar texto" exists.

**Editing:**
- Editar puts the message in the composer: a line "Editando mensaje" with Cancelar above the field, and the button reads Guardar.
- Enter (keyboard) or Guardar saves; Escape or Cancelar restores the draft.
- Unchanged text saves nothing; empty text cannot be saved.
- Saving is optimistic: the body and "(editado)" at once, then the stored message.
- On failure the message goes back, a toast says "No se pudo guardar el cambio.", and the composer takes the edit again, so the text is not lost.
- Edits do not go through the outbox: offline it fails at once, with no request.

**Deleting:**
- Eliminar asks once ("¿Eliminar este mensaje?", "Se borrará para todos y no se puede deshacer.", Cancelar / Eliminar).
- Then it is optimistic, with "Mensaje eliminado" at once. On failure the message goes back with a toast.
- The focus goes to the conversation's heading, since the row's "…" is gone.

**The sidebar:** `message_updated` also refreshes `my_channels()` (joined if one is already on its way), so an edited or deleted last message is right in every sidebar. Edits are rare, and this is one request each.

**The database:** M1's update policy is replaced with one that also requires the channel not archived. No other change: the rest is M1's, proved by its tests.

**The writes** (`editMessage`, `deleteMessage`) are plain updates through the policies. They return the stored row (`select` after `update`: a member reads it).

## What this task teaches

- **Row-level security (2): who may change which column, and when.**
  - The update policy says which rows (members; the author or an admin; not archived).
  - The column grants say which columns (`body`, `deleted_at`).
  - The guard trigger says what each change means (only the author edits; a delete stamps the clock and empties the body).
  - Rejected: an `edit_message()` function. Another endpoint would duplicate rules the table already enforces.
- **Optimistic writes that are not sends (4).**
  - A send must survive a reload, so it lives in the outbox.
  - An edit is a correction of something already stored, so rolling back on failure is enough: the old text is still true, and the new one goes back into the composer.
  - Putting edits in the outbox would mean replaying stale edits after a reload, possibly over a newer one from another device.

## Files to touch

- `supabase/migrations/<new>_edit_and_delete.sql`: the update policy, with not archived.
- `supabase/tests/database/messages.test.sql`, or a new `edit_and_delete.test.sql`: archived refusals; edit and delete rows re-checked.
- `web/src/components/ui/Menu.tsx`: the controlled form. `features/design-system/Showcase.tsx`: shows it.
- `web/src/features/messages/`:
  - `actions.ts` and `actions.test.ts`;
  - `api.ts`: `editMessage`, `deleteMessage`;
  - `mutations.ts`: `useEditing`;
  - `queries.ts`: the sidebar refresh on `message_updated`;
  - `use-long-press.ts` and its test;
  - `message-actions.tsx` (lazy): the menu and the delete dialog;
  - `components/MessageRow.tsx`: the "…" button and `data-message-id`;
  - `components/MessageList.tsx`;
  - `components/Composer.tsx`: editing mode.
- `web/src/routes/_app.c.$channelId.tsx`: the editing state and the actions' rights.
- `web/src/styles/globals.css`: `no-callout`.
- `web/src/lib/i18n/es.ts`, `en.ts`.
- Tests:
  - `Conversation.test.tsx` (the composer's editing, the row's button);
  - `mutations.test.ts` (optimistic, then rolled back).
- `web/e2e/edit-delete.spec.ts` (new).
- `CLAUDE.md`:
  - the M4 and M6 Done when (files);
  - one line under "Who can do what": an archived channel is read-only, so nobody sends, edits or deletes in it;
  - the box and the log.
- `AGENTS.md` §11.

## Data model changes

- **Permissions:** the `messages` update policy also requires the channel not archived. The line added under "Who can do what" says so.
- No table, function, topic or fixed set changes.

## Requirements

1. **The migration:** drop M1's update policy and create it with `not private.is_archived(channel_id)` in both `using` and `with check`.
2. **pgTAP:**
   - in an archived channel, the author cannot edit or delete and an admin cannot delete;
   - outside it, the author edits and deletes, an admin deletes another's but cannot edit it, a member cannot touch another's, and a non-member, an invited and a removed person cannot.
   - Most of these exist in M1; I add the archived ones and re-run the rest.
3. **`messageActions()`,** as above, unit-tested for each kind of person and message.
4. **The "…" button** on rows that have actions, hidden on touch screens; `data-message-id` on every row.
5. **One lazy menu for the conversation,** anchored to the button or the row; Escape and a choice return the focus to the button, or for Eliminar move it as said.
6. **Long press** on touch screens opens the same menu; moving or lifting cancels it; no callout.
7. **The composer's editing mode,** with optimistic save and rollback.
8. **Eliminar** with one confirmation, then optimistic, then rollback on failure.
9. **Copiar texto** writes the body to the clipboard and says "Copiado".
10. **`message_updated`** also refreshes the sidebar.
11. **Every new word in both dictionaries:** Editar, Eliminar, Copiar texto, Copiado, Acciones del mensaje, Editando mensaje, Guardar, the dialog, the two failure toasts.
12. **Playwright** (fresh people and channels):
    - **The Done when:**
      - A edits; B sees the new text and "(editado)" within a second;
      - A deletes; B sees "Mensaje eliminado" within a second;
      - B (a member) has no Editar or Eliminar on A's message, only Copiar texto.
    - The channel's admin deletes a member's message, and has no Editar on it.
    - Escape cancels an edit and brings back the draft; an unchanged save sends nothing.
    - On a phone (touch, 360 px) a long press opens the actions, and Editar works.
    - A deleted last message leaves B's sidebar preview.
    - An archived channel offers only Copiar texto.
    - An edit refused by the server rolls back and keeps the text in the composer.
    - Budget 9 re-run: 500 messages with their "…" buttons, no task over 50 ms.

## Safety notes

None beyond the usual: local stack, invented text, fresh people. No message body is logged.

## Speed budgets affected

- **1:** the "…" button, the long-press hook, the composer's editing mode, and the words. The menu, the dialog and the writes' toasts are lazy. Measured with `npm run size`.
- **9:** a button on each row. Re-measured in `messages.build.spec.ts` at 4× CPU.
- **7:** the "…" is absolutely placed and the editing line sits above the composer, not in the list, so nothing in the list moves.

## Acceptance criteria

- M4's Done when, as amended above (files in M6).
- It works at 360 and 1280; every new string is in both dictionaries.
- `npm run typecheck`, `npm run lint`, `npm test` and `npm run size` pass.
- `supabase db reset` rebuilds from zero, and `supabase test db` passes.

## Checks to run

- `supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`.
- From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run e2e`. Run with as little else open as possible: the full suite pushed the Mac into swap during M3.
- One direct request with a member's token: editing another's message changes nothing.
- One pass by hand in two browsers, then `supabase db reset`.

## Manual test steps

1. `supabase db reset`, `cd web && npm run dev`. Ana and Beto in `general`, in two browsers.
2. Beto: hover his message, "…", Editar. The text is in the field, with "Editando mensaje" above it. Change it and press Enter. Ana sees the new text and "(editado)".
3. Beto: "…", Eliminar, confirm. Both see "Mensaje eliminado".
4. Beto: "…" on Ana's message offers only Copiar texto. Ana, the channel's admin, can delete Beto's messages but not edit them.
5. At 360 px with touch (DevTools device mode): a long press on a message opens the same actions.
6. Editar, then Escape: the field shows the draft again.
