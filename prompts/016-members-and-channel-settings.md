# 016 — Members and channel settings

## Goal

From a channel's header, a panel shows who is in it with their role. From there:

- a person adds people, removes them and changes roles, as their rights allow;
- a person leaves;
- the channel's admins rename it, change its topic, switch it between public and private, and archive it.

Each change reaches the other people's apps live. Someone removed from a channel they have open sees it close with a message.

## Feature

**C5 — Members and channel settings.** Done when: "each row of 'Who can do what' about members is shown working with two browsers: a member of a private channel has no Add control, the last admin cannot leave, and a removed person's open conversation closes with a message; a name or picture changed in a second browser shows in the member panel without a reload."

## Docs read and checked

Nothing new from outside. In the code:

- **`Sheet`** (Base UI dialog, side panel) takes a title and `open`. It needs `initialFocus` and `finalFocus`, as `Dialog` got in C3.
- **`Tabs`, `Menu`, `Dialog`, `Avatar`, `Badge`, `Input`, `RadioGroup`.**

## Code inspected

- **The C1 policies and triggers** already decide every member action:
  - add to public: any member; add to private: channel admin or company admin;
  - remove and role: admins;
  - leave: anyone but the last admin;
  - rename, topic, kind, archive: admins.

  They also send `membership_changed` to the person and `channel_changed` to the channel.
- **The C3 name rule:** unique among public channels only.
- **The sidebar's live wiring (C2):** refetches `my_channels()` on both events.
- **The member count in the header (C4)** and the directory cache (A5), kept current by `profile_changed`.

## Decisions and assumptions

**Opening it.**

- The header's "N miembros" becomes a button that opens the panel on Miembros.
- For whoever can change the channel (its admins and company admins), a gear button ("Ajustes del canal") opens it on Ajustes.
- The panel is a `Sheet` with two tabs, Miembros and Ajustes; Ajustes shows only for those who can use it.
- Direct messages have neither.
- The panel's code loads on the first press.

**The member list.**

- One request when the panel opens: `channel_members` for this channel (`user_id`, `role`, `joined_at`). Names and pictures come from the cached directory, so a name or picture changed elsewhere shows at once (`profile_changed`, A5).
- `channel_changed` refreshes the list live.
- **Order:** admins first, then by name. Each row: picture, name, `@username`, an "Administrador" badge, "Tú" on my own row.

**What each person sees.** The buttons are a courtesy; the database decides. The panel tells the database's own rules apart:

- **Agregar personas:**
  - in a public channel, any member;
  - in a private channel, its admins and company admins (a member of a private channel has no Add control);
  - never in an archived channel.
- **A row's menu (others' rows):** "Hacer administrador" or "Hacer miembro", and "Quitar del canal", for its admins and company admins.
- **"Salir del canal"**, at the bottom, for everyone.
  - When I am the only admin it is disabled, with the reason under it: "Eres el único administrador. Nombra a otro antes de salir."
  - The database refuses it anyway (`last_channel_admin`).

**Adding people.**

- "Agregar personas" turns the panel into a picker: a filter field and the active people not in the channel, each with "Agregar".
- Adding keeps the picker open for more, and "Listo" returns to the list.

**Removing.** No confirmation: it is undone by adding the person back. A toast says "Quitaste a {name} del canal."

**Leaving.** After leaving, the app goes to the next channel (`/`) and forgets this one as the last channel.

**Ajustes** (admins).

- A form: name (checked as typed for a public channel, as in C3; the current name counts as free), topic, Público or Privado, and "Guardar cambios" (disabled until something changes).
- Switching to Público with a name a public channel already has is refused at the name field.
- "Archivar canal" asks once in a dialog: "¿Archivar {name}? Nadie podrá escribir en él y saldrá de Explorar. Lo que tiene se conserva."
- An archived channel stays open for whoever is on it, with a quiet line "Este canal está archivado." under the header. It leaves the sidebar (C2) and Browse (C4). There is no "unarchive" in version 1, as in the spec.

**Removed while looking.**

- The conversation of a channel I was in that leaves my list (removed by someone, or the channel became private while I was not in it) shows "Ya no estás en este canal." with "Explorar canales".
- That differs from an address that never was mine ("Este canal no existe o no estás en él.").
- The panel closes if it was open.

**Company admins not in a private channel** cannot open it from the app (it is in neither their sidebar nor Browse). The database lets them manage it (C1).
- *Assumption:* a list of all channels on `/admin`, to reach those, is outside the spec's C5 and noted as a question for you.
- Company admins who are in a channel get the admin controls in it, even as plain members.

## What this task teaches

- **The interface asks the same questions as the policies, and the policies have the last word.**
  - The panel computes "can I add here?" from my role and the channel's kind, only to hide what would fail.
  - Every action still goes to the database, which refuses on its own; the last-admin rule is shown and also enforced.
  - In a Next.js app with a server you would often check permissions in the route and trust the UI. Here the browser is the client of the database, and a hidden button is not a lock.
- **Live events close what lost access.**
  - When I am removed, `membership_changed` makes my app ask `my_channels()` again. The channel disappears from it, and the open conversation closes with a message.
  - The socket is told to leave that channel's topic by the same refresh (C2's diff). A tampered client could keep listening until its token expires, at most 5 minutes (A6, C1).

## Files to touch

- **`CLAUDE.md`:** C5's box and log; the open question about company admins and private channels they are not in.
- **Design system:** `web/src/components/ui/Sheet.tsx` (`initialFocus`, `finalFocus`).
- **`web/src/features/channels/`:**
  - `api.ts` (`getChannelMembers`), `api-writes.ts` (add, remove, set role, leave, update, archive), `queries.ts` (`channelMembersQuery`, live refresh), `mutations.ts`;
  - `members.ts` (order, rights);
  - `components/MembersPanel.tsx`, `AddPeople.tsx`, `ChannelSettingsForm.tsx`, `ArchiveDialog.tsx`, with tests;
  - `channel-panel.tsx` (the lazy glue);
  - `components/ChannelHeader.tsx` (the count button, the gear).
- **Routes:** `web/src/routes/_app.c.$channelId.tsx` (the panel, the archived line, "Ya no estás en este canal.").
- **Other:** `web/src/lib/i18n/{es,en}.ts`; `web/e2e/members.spec.ts`; `AGENTS.md`.

## Data model changes

None. Every action is plain table access under C1's policies.

## Requirements

1. Branch `feat/c5-members` from C4; `CLAUDE.md`.
2. `Sheet` focus props.
3. The API, queries, mutations, the rights helper, the components, the glue, the header, the channel page states.
4. Vitest:
   - the rights for each kind of person and channel: member of a public channel, member of a private one, channel admin, company admin who is a member, the last admin, a direct message, an archived channel;
   - the order;
   - the panel's controls per right;
   - the picker's filter and Agregar;
   - the settings form (unchanged disables Save, a taken public name, switching kind);
   - the archive dialog;
   - the header buttons.
5. Playwright, with two browsers, on fresh people and fresh channels (the seed stays as it is):
   - **Public channel:** a member adds someone (they see it in their sidebar without a reload). An admin makes them admin and back, and removes them: their open conversation shows "Ya no estás en este canal." and the channel leaves their sidebar.
   - **Private channel:** a member has no "Agregar personas", no row menu and no Ajustes; its admin adds people.
   - **The last admin:** "Salir del canal" is disabled, with the reason. With a second admin it works, and the app moves on.
   - **Ajustes:** rename, topic, switch to private and back, shown in the other browser's header and sidebar live. A taken public name is refused. Archive: the archived line, out of the sidebar, out of Browse.
   - **A company admin who is a plain member** of a private channel can add people to it.
   - **A name or picture** changed in the second browser shows in the open member panel without a reload.
   - **Layout:** no sideways scroll at 360 and 1280; screenshots of the panel and the settings in both themes.
6. Budget 1: the panel is lazy; only the header's buttons join the first screen. All checks; one pass by hand; docs, box, log, commits.

## Safety notes

- No new database rights; every refusal is the database's.
- Removal from a channel is reversible.
- Local stack only; invented names.

## Speed budgets affected

- **Budget 1:** the header's two buttons (bytes); the panel is a lazy chunk.
- **Budget 8:** opening a channel still asks nothing; the member list is one request when the panel opens.

Measured.

## Acceptance criteria

The Done when as written, with the two-browser steps above. The shared checks pass.

## Manual test steps

1. `supabase db reset`; `cd web && npm run dev`.
2. Ana opens `general` → "3 miembros": Ana (Administrador, Tú), Beto, Caro.
3. Beto opens `direccion`? He is not in it. Caro, a member of `direccion`, opens its panel: no "Agregar personas", no row menus, no Ajustes.
4. Ana in `direccion` → Agregar personas → Beto → Agregar: Beto's sidebar shows it at once.
5. Ana → Beto's row → Quitar del canal, with Beto looking at `direccion`: "Ya no estás en este canal."
6. Ana → Ajustes → rename `direccion` to "direccion general" → Guardar: Caro's header and sidebar change live.
7. Ana in `produccion`, where Beto is admin and she is not: as company admin she has the admin controls.
8. `supabase db reset` restores the seed.
