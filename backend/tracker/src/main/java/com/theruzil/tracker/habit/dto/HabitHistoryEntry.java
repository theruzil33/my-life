package com.theruzil.tracker.habit.dto;

import java.time.LocalDate;

import com.theruzil.tracker.habit.TimeOfDay;

public record HabitHistoryEntry(LocalDate date, boolean completed, TimeOfDay timeOfDay, int quantity,
        String note, Integer weeklyGoal, boolean extra) {

    public HabitHistoryEntry(LocalDate date, boolean completed, TimeOfDay slot) {
        this(date, completed, slot, completed ? 1 : 0, null, null, false);
    }

    public HabitHistoryEntry(LocalDate date, boolean completed) {
        this(date, completed, null);
    }
}
