ALTER TABLE tracker_habits ADD COLUMN weekly_goal INTEGER CHECK (weekly_goal BETWEEN 1 AND 7);
ALTER TABLE tracker_habits ADD COLUMN state VARCHAR(16) NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE tracker_habits ADD COLUMN effective_from DATE;
UPDATE tracker_habits SET frequency = 'FREE' WHERE type = 'TASK';

CREATE TABLE tracker_plan_history (
    habit_id BIGINT NOT NULL REFERENCES tracker_habits(id) ON DELETE CASCADE,
    valid_until DATE NOT NULL,
    frequency VARCHAR(32) NOT NULL,
    weekday_mask INTEGER NOT NULL,
    slot_mask INTEGER NOT NULL,
    weekly_goal INTEGER,
    state VARCHAR(16) NOT NULL,
    PRIMARY KEY (habit_id, valid_until)
);

ALTER TABLE tracker_habit_completions ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 9999);
ALTER TABLE tracker_habit_completions ADD COLUMN note VARCHAR(500);
