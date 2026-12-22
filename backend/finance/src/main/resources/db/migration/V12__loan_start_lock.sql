ALTER TABLE loan_settings ADD COLUMN start_locked BOOLEAN DEFAULT FALSE NOT NULL;

-- Only linked movements and actual loan adjustments count. A hold can also
-- result from pausing automation, so it is not evidence of payment.
UPDATE loan_settings SET start_locked = TRUE
WHERE user_id IN (
    SELECT user_id FROM finance_operations WHERE due_id IS NOT NULL
    UNION ALL SELECT user_id FROM finance_transfers WHERE due_id IS NOT NULL
    UNION ALL SELECT user_id FROM loan_dues WHERE kind IN ('ADJUST','TERM','REDUCE')
);
