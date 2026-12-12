-- C6 (042): a membership notice is a message of its own kind. Added alone: a new enum value cannot
-- be used in the transaction that adds it (037's lesson); the next migration uses it.
alter type public.message_kind add value 'member';
