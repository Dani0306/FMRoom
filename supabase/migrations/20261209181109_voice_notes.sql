-- M7: voice notes. A voice note carries its length and its peaks, measured while recording, so the
-- list draws it without downloading it: both are required, and at most 200 peaks.

alter table public.attachments
  add constraint attachments_voice_has_shape check (
    kind <> 'voice'
    or (duration_ms is not null and waveform is not null and jsonb_array_length(waveform) between 1 and 200)
  );
