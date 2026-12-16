package com.theruzil.tracker.habit;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.SortedMap;
import java.util.TreeMap;

import org.hibernate.annotations.SortNatural;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.MapKeyColumn;
import jakarta.persistence.Table;

@Entity
@Table(name = "tracker_habits")
public class Habit {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "name", nullable = false, length = 200)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false, length = 16)
    private ActivityType type;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Enumerated(EnumType.STRING)
    @Column(name = "frequency", nullable = false, length = 32)
    private HabitFrequency frequency;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "tracker_habit_weekdays", joinColumns = @JoinColumn(name = "habit_id"))
    @Column(name = "day_of_week", nullable = false)
    @Convert(converter = DayOfWeekConverter.class)
    private Set<DayOfWeek> weekdays = new LinkedHashSet<>();

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "tracker_habit_time_of_day", joinColumns = @JoinColumn(name = "habit_id"))
    @Column(name = "time_of_day", nullable = false)
    @Enumerated(EnumType.STRING)
    private Set<TimeOfDay> timeOfDay = new LinkedHashSet<>();

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Enumerated(EnumType.STRING)
    @Column(length = 16, nullable = false)
    private ActivityState state = ActivityState.ACTIVE;

    private Integer weeklyGoal;
    private LocalDate effectiveFrom;

    @ElementCollection
    @CollectionTable(name = "tracker_plan_history", joinColumns = @JoinColumn(name = "habit_id"))
    @MapKeyColumn(name = "valid_until")
    @SortNatural
    private SortedMap<LocalDate, Plan> previous = new TreeMap<>();

    Plan currentPlan() {
        return Plan.of(frequency, type == ActivityType.TASK ? Set.of() : weekdays, timeOfDay, weeklyGoal, state);
    }

    Plan planOn(LocalDate date) {
        if (effectiveFrom == null || !date.isBefore(effectiveFrom)) {
            return currentPlan();
        }
        // Each key is the exclusive end of the corresponding plan.
        SortedMap<LocalDate, Plan> versions = previous.tailMap(date.plusDays(1));
        return versions.get(versions.firstKey());
    }

    void preserveBefore(LocalDate today) {
        if (today.isAfter(startDate) && !today.equals(effectiveFrom)) {
            previous.put(today, currentPlan());
            effectiveFrom = today;
        }
    }

    void setState(ActivityState state) {
        this.state = state;
    }

    void setWeeklyGoal(Integer weeklyGoal) {
        this.weeklyGoal = weeklyGoal;
    }

    protected Habit() {
    }

    public Habit(Long userId, ActivityType type, String name, LocalDate startDate, HabitFrequency frequency,
            Set<DayOfWeek> weekdays, Instant now) {
        this(userId, type, name, startDate, frequency, weekdays, Set.of(), now);
    }

    public Habit(Long userId, ActivityType type, String name, LocalDate startDate, HabitFrequency frequency,
            Set<DayOfWeek> weekdays, Set<TimeOfDay> timeOfDay, Instant now) {
        this.userId = userId;
        this.type = type;
        this.createdAt = now;
        apply(name, startDate, frequency, weekdays, timeOfDay, now);
    }

    public void update(String name, LocalDate startDate, HabitFrequency frequency, Set<DayOfWeek> weekdays,
            Instant now) {
        update(name, startDate, frequency, weekdays, Set.of(), now);
    }

    public void update(String name, LocalDate startDate, HabitFrequency frequency, Set<DayOfWeek> weekdays,
            Set<TimeOfDay> timeOfDay, Instant now) {
        apply(name, startDate, frequency, weekdays, timeOfDay, now);
    }

    public boolean isScheduledOn(LocalDate date) {
        return !date.isBefore(startDate) && planOn(date).includes(date);
    }

    private void apply(String name, LocalDate startDate, HabitFrequency frequency, Set<DayOfWeek> weekdays,
            Set<TimeOfDay> timeOfDay, Instant now) {
        this.name = name;
        this.startDate = startDate;
        this.frequency = type == ActivityType.TASK ? HabitFrequency.FREE : frequency;
        this.weekdays.clear();
        if (this.frequency == HabitFrequency.SPECIFIC_WEEKDAYS && weekdays != null) {
            this.weekdays.addAll(weekdays);
        }
        this.timeOfDay.clear();
        if (timeOfDay != null) {
            this.timeOfDay.addAll(timeOfDay);
        }
        this.updatedAt = now;
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public String getName() {
        return name;
    }

    public ActivityType getType() {
        return type;
    }

    public LocalDate getStartDate() {
        return startDate;
    }

    public HabitFrequency getFrequency() {
        return frequency;
    }

    public Set<DayOfWeek> getWeekdays() {
        return weekdays;
    }

    public Set<TimeOfDay> getTimeOfDay() {
        return timeOfDay;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
