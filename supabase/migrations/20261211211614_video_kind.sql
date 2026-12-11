-- 037: videos that play in the conversation. A new value of an enum cannot be used in the
-- transaction that adds it, so it is added here alone; 20261211211616 uses it.
alter type public.attachment_kind add value 'video';
