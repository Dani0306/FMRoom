import {
  Check,
  Mic,
  Paperclip,
  Pencil,
  Reply,
  SendHorizontal,
  X,
} from "lucide-react";
import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Button } from "@/components/ui/Button.tsx";
import { Icon } from "@/components/ui/Icon.tsx";
import { IconButton } from "@/components/ui/IconButton.tsx";
import { fieldBase } from "@/components/ui/Input.tsx";
import { cx } from "@/lib/cx.ts";
import { useT } from "@/lib/i18n/index.ts";
import { useMediaQuery } from "@/lib/use-media-query.ts";
import type { Attachments } from "../attachments/use-attachments.ts";
import type { Recorded } from "../voice/recorder.ts";
import {
  insertMention,
  matchMentionables,
  mentionAt,
  optionId,
  type Mentionable,
  type MentionQuery,
} from "../mentions.ts";

// The tray of attached files loads with the first one (M6).
const AttachmentTray = lazy(() =>
  import("./AttachmentTray.tsx").then((module) => ({
    default: module.AttachmentTray,
  })),
);
// The list an `@` opens loads with the first `@` of a conversation (O2).
const MentionPicker = lazy(() => import("./MentionPicker.tsx"));
// Recording a voice note loads on the first press of the microphone (M7).
const VoiceRecorder = lazy(() => import("../voice/VoiceRecorder.tsx"));
// The paperclip's two ways to attach (037) load on its first press.
const AttachMenu = lazy(() => import("../attach-menu.tsx"));

type ComposerProps = {
  channelName: string;
  /** A direct message: "Escribe a Beto", not "Escribe en Beto". */
  toPerson?: boolean;
  /** What was typed here before and not sent (the parent keys this by channel). */
  initialDraft: string;
  onDraftChange: (text: string) => void;
  onSend: (body: string) => void;
  /**
   * Editing one of my messages (M4): `initialDraft` is its text, the button saves, and Escape or
   * Cancelar gives up. The parent keys the composer by what it edits, so leaving brings the draft back.
   */
  editing?: boolean;
  onCancelEdit?: () => void;
  /** Answering a message (M5): its author and text, on one line above the field. */
  replyingTo?: { id: string; name: string; body: string } | null;
  onCancelReply?: () => void;
  /** The files attached to the message being written (M6); none while editing. */
  files?: Attachments;
  /** Uploads and sends a recorded voice note as its own message (M7); absent where one cannot be sent. */
  onSendVoice?: (
    recorded: Recorded,
    onProgress: (share: number) => void,
  ) => Promise<void>;
  /** Who an `@` can mention here (O2): null until asked for, with `onWantMentions`. */
  mentionables?: Mentionable[] | null;
  onWantMentions?: () => void;
};

/**
 * Where a message is written. Grows to six lines, then scrolls. With a keyboard, Enter sends and
 * Shift+Enter breaks the line; on a phone Enter breaks the line and the button sends.
 */
export function Composer({
  channelName,
  toPerson = false,
  initialDraft,
  onDraftChange,
  onSend,
  editing = false,
  onCancelEdit,
  replyingTo = null,
  onCancelReply,
  files,
  onSendVoice,
  mentionables = null,
  onWantMentions,
}: ComposerProps) {
  const t = useT();
  const [text, setText] = useState(initialDraft);
  const field = useRef<HTMLTextAreaElement>(null);
  const phone = useMediaQuery("(pointer: coarse)");

  // Fit the text: measured, because `field-sizing: content` is not in every browser yet.
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = "auto";
    // Empty, it is one line: Chrome measures the placeholder too, and "Escribe en {a 50-character
    // channel}" made the empty field four lines tall on a phone (P3's worst case).
    if (!text) {
      element.style.height = "";
      return;
    }
    // scrollHeight leaves the border out; without it the field always overflows by 2 px.
    element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`;
  }, [text]);

  // Editing starts here: the field has the message, the caret at its end.
  useEffect(() => {
    const element = field.current;
    if (!editing || !element) return;
    element.focus();
    element.setSelectionRange(element.value.length, element.value.length);
  }, [editing]);

  // Answering starts here: the field takes the focus, the draft stays.
  const replyingId = replyingTo?.id ?? null;
  useEffect(() => {
    if (replyingId) field.current?.focus();
  }, [replyingId]);

  // The `@…` before the caret (O2): its list, the person ↑ ↓ point at, and an Escape that closed it.
  const listId = useId();
  const [typed, setTyped] = useState<MentionQuery | null>(null);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const options =
    typed && mentionables ? matchMentionables(mentionables, typed.query, 8, t('mentions.everyone')) : [];
  const listOpen =
    typed !== null &&
    options.length > 0 &&
    dismissed !== typed.start &&
    !editing;

  function follow(element: HTMLTextAreaElement) {
    const next =
      element.selectionStart === element.selectionEnd
        ? mentionAt(element.value, element.selectionStart)
        : null;
    if (next?.start !== typed?.start || next?.query !== typed?.query)
      setActive(0);
    setTyped(next);
    if (next && !mentionables) onWantMentions?.();
  }

  function pick(person: Mentionable) {
    const element = field.current;
    if (!element || !typed) return;
    const inserted = insertMention(
      text,
      typed,
      element.selectionStart,
      person.username,
    );
    change(inserted.text);
    setTyped(null);
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(inserted.caret, inserted.caret);
    });
  }

  function change(next: string) {
    setText(next);
    onDraftChange(next);
  }

  // Recording a voice note: the panel takes the field's place; what was typed stays.
  const [recording, setRecording] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  // 037: "Archivo · calidad original" has its own picker, with no type filter.
  const originalPicker = useRef<HTMLInputElement>(null);
  const [attachAnchor, setAttachAnchor] = useState<HTMLElement | null>(null);
  const [attachMenuLoaded, setAttachMenuLoaded] = useState(false);
  const attached = files?.uploads.length ?? 0;
  // Pressed while files are still uploading: it goes when they are done (M6).
  const [waiting, setWaiting] = useState(false);
  // The text when a waiting send finally goes (it may have changed meanwhile).
  const latestText = useRef(text);
  useEffect(() => {
    latestText.current = text;
  }, [text]);

  function go(body: string) {
    setWaiting(false);
    onSend(body);
    change("");
    field.current?.focus();
  }

  function send() {
    const body = text.replace(/\s+$/, "");
    if (!body.trim() && attached === 0) return;
    if (files && attached > 0 && !files.ready) {
      setWaiting(true);
      files.whenReady(() => go(latestText.current.replace(/\s+$/, "")));
      return;
    }
    go(body);
  }

  // Nothing left to send (every file removed, no text): stop waiting.
  if (waiting && attached === 0 && !text.trim()) {
    setWaiting(false);
    files?.stopWaiting();
  }

  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = Array.from(event.clipboardData.files);
    if (!files || editing || pasted.length === 0) return;
    event.preventDefault();
    files.add(pasted);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // The mention list first: its keys never send, cancel an edit or drop a reply.
    if (listOpen) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        setActive(
          (index) =>
            (index + (event.key === "ArrowDown" ? 1 : options.length - 1)) %
            options.length,
        );
        return;
      }
      if (
        (event.key === "Enter" || event.key === "Tab") &&
        !event.shiftKey &&
        !event.nativeEvent.isComposing
      ) {
        event.preventDefault();
        pick(options[active] ?? options[0]!);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setDismissed(typed.start);
        return;
      }
    }
    // Not while an input method is composing (Japanese, accents on some keyboards).
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !phone &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      send();
    } else if (event.key === "Escape" && editing) {
      event.preventDefault();
      onCancelEdit?.();
    } else if (event.key === "Escape" && replyingTo) {
      event.preventDefault();
      onCancelReply?.();
    }
  }

  return (
    <form
      className="relative flex shrink-0 flex-col gap-1 border-t border-divider bg-surface px-3 pt-2 pb-4"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        send();
      }}
    >
      {editing ? (
        <div className="flex items-center gap-2 text-small text-muted">
          <Icon icon={Pencil} size="sm" />
          <span className="flex-1">{t("composer.editing")}</span>
          <Button variant="ghost" size="sm" onClick={onCancelEdit}>
            {t("common.cancel")}
          </Button>
        </div>
      ) : replyingTo ? (
        <div className="flex min-w-0 items-center gap-2 text-small text-muted">
          <Icon icon={Reply} size="sm" />
          <p className="min-w-0 flex-1 truncate">
            <span className="font-semibold text-text">
              {t("composer.replyingTo", { name: replyingTo.name })}
            </span>{" "}
            {replyingTo.body}
          </p>
          <IconButton
            icon={X}
            label={t("composer.cancelReply")}
            size="sm"
            onClick={onCancelReply}
          />
        </div>
      ) : null}
      {listOpen ? (
        <Suspense fallback={null}>
          <MentionPicker
            id={listId}
            people={options}
            active={Math.min(active, options.length - 1)}
            onPick={pick}
            onHover={setActive}
          />
        </Suspense>
      ) : null}
      {recording && onSendVoice ? (
        <Suspense fallback={null}>
          <VoiceRecorder
            onSend={onSendVoice}
            onClose={() => {
              setRecording(false);
              requestAnimationFrame(() => field.current?.focus());
            }}
          />
        </Suspense>
      ) : null}
      {files && attached > 0 && !editing && !recording ? (
        <Suspense fallback={null}>
          <AttachmentTray
            uploads={files.uploads}
            onRemove={files.remove}
            onRetry={files.retry}
          />
        </Suspense>
      ) : null}
      {waiting && !recording ? (
        <p role="status" className="text-caption text-muted">
          {t("attach.waiting")}
        </p>
      ) : null}
      <div className={cx("flex items-end gap-2", recording && "hidden")}>
        {onSendVoice && !editing ? (
          <IconButton
            icon={Mic}
            label={t("voice.record")}
            onClick={() => setRecording(true)}
          />
        ) : null}
        {files && !editing ? (
          <>
            <IconButton
              icon={Paperclip}
              label={t("attach.open")}
              aria-haspopup="menu"
              onClick={(event) => {
                setAttachMenuLoaded(true);
                setAttachAnchor(event.currentTarget);
              }}
            />
            <input
              ref={picker}
              type="file"
              accept="image/*,video/*"
              multiple
              hidden
              onChange={(event) => {
                files.add(Array.from(event.target.files ?? []));
                event.target.value = "";
              }}
            />
            <input
              ref={originalPicker}
              type="file"
              multiple
              hidden
              onChange={(event) => {
                files.add(Array.from(event.target.files ?? []), "original");
                event.target.value = "";
              }}
            />
            {attachMenuLoaded ? (
              <Suspense fallback={null}>
                <AttachMenu
                  anchor={attachAnchor}
                  onClose={() => setAttachAnchor(null)}
                  onMedia={() => picker.current?.click()}
                  onOriginal={() => originalPicker.current?.click()}
                />
              </Suspense>
            ) : null}
          </>
        ) : null}
        <textarea
          ref={field}
          rows={1}
          aria-label={t("composer.label")}
          placeholder={t(
            toPerson ? "composer.placeholderDm" : "composer.placeholder",
            { name: channelName },
          )}
          value={text}
          onChange={(event) => {
            change(event.target.value);
            follow(event.target);
          }}
          onSelect={(event) => follow(event.currentTarget)}
          aria-autocomplete="list"
          aria-controls={listOpen ? listId : undefined}
          aria-activedescendant={
            listOpen ? optionId(listId, active) : undefined
          }
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          className={cx(
            fieldBase,
            "max-h-(--composer-max-height) min-h-(--control-height) flex-1 resize-none overflow-y-auto py-2.5 placeholder:truncate outline-0 rounded-md",
          )}
        />
        <IconButton
          type="submit"
          icon={editing ? Check : SendHorizontal}
          label={t(editing ? "composer.save" : "composer.send")}
          variant="primary"
          disabled={!text.trim() && (editing || attached === 0)}
        />
      </div>
    </form>
  );
}
