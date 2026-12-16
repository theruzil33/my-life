package com.theruzil.tracker.habit;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.Set;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

@Embeddable
record Plan(@Enumerated(EnumType.STRING) @Column(length = 32) HabitFrequency frequency,
            int weekdayMask, int slotMask, Integer weeklyGoal,
            @Enumerated(EnumType.STRING) @Column(length = 16) ActivityState state) {

    static Plan of(HabitFrequency frequency, Set<DayOfWeek> weekdays, Set<TimeOfDay> slots,
            Integer goal, ActivityState state) {
        int days = weekdays.stream().mapToInt(day -> 1 << day.getValue()).sum();
        return new Plan(frequency, days, slots.stream().mapToInt(Plan::bit).sum(), goal, state);
    }

    private static int bit(TimeOfDay slot) {
        return switch (slot) {
            case MORNING -> 1;
            case DAY -> 2;
            case EVENING -> 4;
        };
    }

    List<TimeOfDay> slots() {
        return Arrays.stream(TimeOfDay.values()).filter(slot -> (slotMask & bit(slot)) != 0).toList();
    }

    List<DayOfWeek> weekdays() {
        return Arrays.stream(DayOfWeek.values()).filter(day -> (weekdayMask & (1 << day.getValue())) != 0).toList();
    }

    boolean includes(LocalDate date) {
        return state == ActivityState.ACTIVE && (frequency != HabitFrequency.SPECIFIC_WEEKDAYS
                || (weekdayMask & (1 << date.getDayOfWeek().getValue())) != 0);
    }
}
