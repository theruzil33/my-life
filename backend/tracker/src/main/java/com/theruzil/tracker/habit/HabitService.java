package com.theruzil.tracker.habit;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.theruzil.tracker.habit.dto.CompletionDetails;
import com.theruzil.tracker.habit.dto.HabitHistoryEntry;
import com.theruzil.tracker.habit.dto.HabitHistoryResponse;
import com.theruzil.tracker.habit.dto.HabitOnDateResponse;
import com.theruzil.tracker.habit.dto.HabitRequest;
import com.theruzil.tracker.habit.dto.HabitResponse;
import com.theruzil.tracker.habit.dto.ImportedActivityResult;
import com.theruzil.tracker.habit.dto.ImportedCompletion;
import com.theruzil.tracker.habit.dto.TimeOfDayCompletion;

@Service
public class HabitService {

    private final HabitRepository habitRepository;
    private final HabitCompletionRepository completionRepository;
    private final Clock clock;

    public HabitService(HabitRepository habitRepository, HabitCompletionRepository completionRepository, Clock clock) {
        this.habitRepository = habitRepository;
        this.completionRepository = completionRepository;
        this.clock = clock;
    }

    @Transactional
    public HabitResponse create(Long userId, HabitRequest request) {
        validateDefinition(request);
        Instant now = Instant.now(clock);
        Habit habit = new Habit(userId, request.type(), request.name().trim(), request.startDate(), request.frequency(),
                requestedWeekdays(request), requestedTimeOfDay(request), now);
        habit.setWeeklyGoal(goal(request));
        Habit saved = habitRepository.save(habit);
        if (request.type() == ActivityType.HABIT && Boolean.TRUE.equals(request.markPastCompleted())) {
            markPastCompletions(saved, now);
        }
        return toResponse(saved);
    }

    @Transactional
    public HabitResponse update(Long userId, Long habitId, HabitRequest request) {
        Habit habit = requireHabit(userId, habitId);
        if (request != null && request.type() != null && request.type() != habit.getType()) {
            request = new HabitRequest(request.name(), request.startDate(), request.frequency(), request.weekdays(),
                    habit.getType(), request.timeOfDay(), false, request.weeklyGoal());
        }
        validateDefinition(request);
        if (request.startDate().isAfter(habit.getStartDate())) {
            throw new InvalidHabitDataException("Нельзя скрыть прошлые дни переносом даты начала");
        }
        Plan current = habit.currentPlan();
        HabitFrequency frequency = habit.getType() == ActivityType.TASK ? HabitFrequency.FREE : request.frequency();
        var weekdays = frequency == HabitFrequency.FREE ? Set.<DayOfWeek>of() : requestedWeekdays(request);
        var slots = requestedTimeOfDay(request);
        if (!current.equals(Plan.of(frequency, weekdays, slots, goal(request), current.state()))) {
            habit.preserveBefore(today());
        }
        habit.setWeeklyGoal(goal(request));
        habit.update(request.name().trim(), request.startDate(), frequency, weekdays, slots, Instant.now(clock));
        return toResponse(habitRepository.save(habit));
    }

    @Transactional
    public void delete(Long userId, Long habitId) {
        Habit habit = requireHabit(userId, habitId);
        habitRepository.delete(habit);
    }

    @Transactional(readOnly = true)
    public List<HabitOnDateResponse> listOnDate(Long userId, LocalDate date, ActivityType type) {
        LocalDate target = date != null ? date : today();
        List<Habit> habits = habitRepository.findScheduledOn(userId, target, type);
        var facts = completions(habits, target, target);
        return habits.stream().map(habit -> toOnDateResponse(habit, target,
                facts.getOrDefault(habit.getId(), Map.of()))).toList();
    }

    @Transactional(readOnly = true)
    public List<HabitResponse> catalog(Long userId) {
        return habitRepository.findStartedBy(userId, today()).stream().map(this::toResponse).toList();
    }

    @Transactional
    public HabitResponse changeState(Long userId, Long id, ActivityState state) {
        Habit habit = requireHabit(userId, id);
        if (state == ActivityState.PAUSED && habit.getType() != ActivityType.HABIT) {
            throw new InvalidHabitDataException("Пауза доступна только для привычки");
        }
        if (habit.currentPlan().state() != state) {
            habit.preserveBefore(today());
            habit.setState(state);
        }
        return toResponse(habit);
    }

    @Transactional(readOnly = true)
    public List<HabitHistoryResponse> allHistory(Long userId) {
        return history(userId, habitRepository.findEarliestStartDate(userId).orElse(today()), today());
    }

    @Transactional(readOnly = true)
    public List<HabitHistoryResponse> history(Long userId, LocalDate from, LocalDate to) {
        if (from == null || to == null) {
            throw new InvalidHabitDataException("History range is required");
        }
        if (from.isAfter(to)) {
            throw new InvalidHabitDataException("History range start must not be after range end");
        }
        List<Habit> habits = habitRepository.findStartedBy(userId, to);
        var facts = completions(habits, from, to);
        List<HabitHistoryResponse> result = new ArrayList<>();
        for (Habit habit : habits) {
            var remaining = new HashMap<>(facts.getOrDefault(habit.getId(), Map.of()));
            List<HabitHistoryEntry> days = new ArrayList<>();
            boolean free = habit.getType() == ActivityType.TASK;
            if (!free) {
                for (LocalDate day : scheduledDates(habit, from, to)) {
                    Plan plan = habit.planOn(day);
                    List<TimeOfDay> slots = plan.slots();
                    if (slots.isEmpty()) {
                        days.add(entry(day, null, remaining.remove(new CompletionKey(day, null)), plan.weeklyGoal(), false));
                    }
                    for (TimeOfDay slot : slots) {
                        days.add(entry(day, slot, remaining.remove(new CompletionKey(day, slot)), plan.weeklyGoal(), false));
                    }
                }
            }
            // Keep facts even when the corresponding slot no longer exists.
            remaining.forEach((key, fact) -> days.add(entry(key.date(), key.timeOfDay(), fact, null, !free)));
            days.sort(Comparator.comparing(HabitHistoryEntry::date)
                    .thenComparing(HabitHistoryEntry::timeOfDay, Comparator.nullsFirst(Comparator.naturalOrder())));
            if (!days.isEmpty() || (free && habit.planOn(to).state() == ActivityState.ACTIVE)) {
                result.add(new HabitHistoryResponse(habit.getId(), habit.getName(), habit.getStartDate(),
                        habit.getFrequency(), sortedWeekdays(habit), days, habit.getType(), sortedTimeOfDay(habit)));
            }
        }
        return result;
    }

    @Transactional
    public HabitOnDateResponse markCompleted(Long userId, Long habitId, LocalDate date, TimeOfDay timeOfDay) {
        Habit habit = requireHabit(userId, habitId);
        validateCompletionDate(habit, date, timeOfDay);
        if (!completionRepository.existsByHabitIdAndCompletedOnAndTimeOfDay(habitId, date, timeOfDay)) {
            completionRepository.save(new HabitCompletion(habitId, date, timeOfDay, Instant.now(clock)));
        }
        return completionResponse(habit, date, timeOfDay, true);
    }

    @Transactional
    public HabitOnDateResponse describe(Long userId, Long id, LocalDate date, TimeOfDay slot, CompletionDetails details) {
        Habit habit = requireHabit(userId, id);
        validateCompletionDate(habit, date, slot);
        HabitCompletion fact = completionRepository.findByHabitIdAndCompletedOnAndTimeOfDayValue(id, date,
                HabitCompletion.storageValue(slot)).orElseGet(() -> new HabitCompletion(id, date, slot, Instant.now(clock)));
        fact.describe(details.quantity(), details.note());
        completionRepository.save(fact);
        return completionResponse(habit, date, slot, true);
    }

    @Transactional
    public HabitOnDateResponse unmarkCompleted(Long userId, Long habitId, LocalDate date, TimeOfDay timeOfDay) {
        Habit habit = requireHabit(userId, habitId);
        validateCompletionDate(habit, date, timeOfDay);
        completionRepository.deleteByHabitIdAndCompletedOnAndTimeOfDay(habitId, date, timeOfDay);
        return completionResponse(habit, date, timeOfDay, false);
    }

    @Transactional
    public ImportedActivityResult importActivity(Long userId, ActivityType type, String name, LocalDate startDate,
            Set<TimeOfDay> timeOfDay, Collection<ImportedCompletion> importedCompletions) {
        Habit habit = habitRepository.findByUserIdAndTypeAndNameOrderById(userId, type, name).stream()
                .findFirst()
                .orElse(null);
        boolean created = false;
        if (habit == null) {
            Instant now = Instant.now(clock);
            habit = habitRepository.save(new Habit(userId, type, name, startDate, HabitFrequency.DAILY, Set.of(),
                    timeOfDay, now));
            created = true;
        }
        int saved = saveImportedCompletions(habit, importedCompletions);
        return new ImportedActivityResult(created, saved);
    }

    private int saveImportedCompletions(Habit habit, Collection<ImportedCompletion> importedCompletions) {
        if (importedCompletions == null || importedCompletions.isEmpty()) {
            return 0;
        }
        Instant now = Instant.now(clock);
        LocalDate today = today();
        Set<CompletionKey> seen = new HashSet<>();
        List<HabitCompletion> completions = new ArrayList<>();
        for (ImportedCompletion imported : importedCompletions) {
            LocalDate date = imported.date();
            TimeOfDay timeOfDay = imported.timeOfDay();
            if (date == null || date.isAfter(today)) {
                continue;
            }
            if (!habit.isScheduledOn(date)) {
                continue;
            }
            List<TimeOfDay> slots = habit.planOn(date).slots();
            if (slots.isEmpty()) {
                if (timeOfDay != null) {
                    continue;
                }
            }
            else if (timeOfDay == null || !slots.contains(timeOfDay)) {
                continue;
            }
            CompletionKey key = new CompletionKey(date, timeOfDay);
            if (seen.contains(key)
                    || completionRepository.existsByHabitIdAndCompletedOnAndTimeOfDay(habit.getId(), date, timeOfDay)) {
                continue;
            }
            seen.add(key);
            completions.add(new HabitCompletion(habit.getId(), date, timeOfDay, now));
        }
        if (completions.isEmpty()) {
            return 0;
        }
        completionRepository.saveAll(completions);
        return completions.size();
    }

    private Integer goal(HabitRequest request) {
        return request.type() == ActivityType.HABIT && request.frequency() == HabitFrequency.WEEKLY
                ? request.weeklyGoal() : null;
    }

    private void validateDefinition(HabitRequest request) {
        if (request == null) {
            throw new InvalidHabitDataException("Habit data is required");
        }
        if (request.name() == null || request.name().isBlank()) {
            throw new InvalidHabitDataException("Habit name must not be blank");
        }
        if (request.startDate() == null) {
            throw new InvalidHabitDataException("Habit start date is required");
        }
        if (request.startDate().isAfter(today())) {
            throw new InvalidHabitDataException("Habit start date must not be in the future");
        }
        if (request.type() == ActivityType.HABIT && (request.frequency() == null || request.frequency() == HabitFrequency.FREE)) {
            throw new InvalidHabitDataException("Habit frequency is required");
        }
        if (request.type() == null) {
            throw new InvalidHabitDataException("Activity type is required");
        }
        if (request.type() == ActivityType.HABIT && request.frequency() == HabitFrequency.WEEKLY
                && (goal(request) == null || goal(request) < 1 || goal(request) > 7 || Boolean.TRUE.equals(request.markPastCompleted()))) {
            throw new InvalidHabitDataException("Укажите от 1 до 7 дней в неделю без автозаполнения");
        }
        if (request.type() == ActivityType.HABIT && request.frequency() == HabitFrequency.SPECIFIC_WEEKDAYS && requestedWeekdays(request).isEmpty()) {
            throw new InvalidHabitDataException("At least one weekday is required for specific weekdays frequency");
        }
        if (request.timeOfDay() != null) {
            if (request.timeOfDay().stream().anyMatch(Objects::isNull)) {
                throw new InvalidHabitDataException("Time of day must not be null");
            }
            if (new HashSet<>(request.timeOfDay()).size() != request.timeOfDay().size()) {
                throw new InvalidHabitDataException("Time of day must not contain duplicates");
            }
        }
    }

    private void validateCompletionDate(Habit habit, LocalDate date, TimeOfDay timeOfDay) {
        if (date == null) {
            throw new InvalidHabitDataException("Completion date is required");
        }
        if (date.isAfter(today())) {
            throw new InvalidHabitDataException("Completion date must not be in the future");
        }
        if (date.isBefore(habit.getStartDate())) {
            throw new InvalidHabitDataException("Completion date must not be before the habit start date");
        }
        if (!habit.isScheduledOn(date)) {
            throw new InvalidHabitDataException("Habit is not scheduled on the given date");
        }
        var slots = habit.planOn(date).slots();
        if (slots.isEmpty() && timeOfDay != null) {
            throw new InvalidHabitDataException("Time of day must not be specified for activity without time of day");
        }
        if (!slots.isEmpty() && timeOfDay == null) {
            throw new InvalidHabitDataException("Time of day is required for activity with time of day");
        }
        if (timeOfDay != null && !slots.contains(timeOfDay)) {
            throw new InvalidHabitDataException("Time of day is not part of the activity");
        }
    }

    private Habit requireHabit(Long userId, Long habitId) {
        return habitRepository.findByIdAndUserId(habitId, userId)
                .orElseThrow(() -> new HabitNotFoundException("Habit not found"));
    }

    private Map<Long, Map<CompletionKey, HabitCompletion>> completions(List<Habit> habits, LocalDate from, LocalDate to) {
        if (habits.isEmpty()) {
            return Map.of();
        }
        Set<Long> ids = habits.stream().map(Habit::getId).collect(Collectors.toSet());
        return completionRepository.findByHabitIdInAndCompletedOnBetween(ids, from, to).stream()
                .collect(Collectors.groupingBy(HabitCompletion::getHabitId, Collectors.toMap(
                        fact -> new CompletionKey(fact.getCompletedOn(), fact.getTimeOfDay()), fact -> fact)));
    }

    private HabitOnDateResponse completionResponse(Habit habit, LocalDate date, TimeOfDay changed, boolean completed) {
        var facts = new HashMap<>(completions(List.of(habit), date, date).getOrDefault(habit.getId(), Map.of()));
        var key = new CompletionKey(date, changed);
        if (completed) {
            facts.computeIfAbsent(key, ignored -> new HabitCompletion(habit.getId(), date, changed, Instant.now(clock)));
        } else {
            facts.remove(key);
        }
        return toOnDateResponse(habit, date, facts);
    }

    private void markPastCompletions(Habit habit, Instant now) {
        LocalDate lastPastDate = today().minusDays(1);
        List<LocalDate> pastScheduledDates = scheduledDates(habit, habit.getStartDate(), lastPastDate);
        if (pastScheduledDates.isEmpty()) {
            return;
        }
        List<TimeOfDay> timeOfDay = sortedTimeOfDay(habit);
        List<HabitCompletion> completions = new ArrayList<>();
        for (LocalDate date : pastScheduledDates) {
            if (timeOfDay.isEmpty()) {
                completions.add(new HabitCompletion(habit.getId(), date, now));
            }
            else {
                for (TimeOfDay slot : timeOfDay) {
                    completions.add(new HabitCompletion(habit.getId(), date, slot, now));
                }
            }
        }
        completionRepository.saveAll(completions);
    }

    private List<LocalDate> scheduledDates(Habit habit, LocalDate from, LocalDate to) {
        LocalDate cursor = from.isBefore(habit.getStartDate()) ? habit.getStartDate() : from;
        List<LocalDate> dates = new ArrayList<>();
        while (!cursor.isAfter(to)) {
            if (habit.isScheduledOn(cursor)) {
                dates.add(cursor);
            }
            cursor = cursor.plusDays(1);
        }
        return dates;
    }

    private Set<DayOfWeek> requestedWeekdays(HabitRequest request) {
        if (request.frequency() != HabitFrequency.SPECIFIC_WEEKDAYS || request.weekdays() == null) {
            return Set.of();
        }
        return request.weekdays().stream()
                .filter(Objects::nonNull)
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    private Set<TimeOfDay> requestedTimeOfDay(HabitRequest request) {
        if (request.timeOfDay() == null) {
            return Set.of();
        }
        return request.timeOfDay().stream()
                .filter(Objects::nonNull)
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    private HabitResponse toResponse(Habit habit) {
        Plan plan = habit.currentPlan();
        return new HabitResponse(habit.getId(), habit.getName(), habit.getStartDate(), habit.getFrequency(),
                plan.weekdays(), habit.getType(), plan.slots(), plan.weeklyGoal(), plan.state());
    }

    private HabitHistoryEntry entry(LocalDate date, TimeOfDay slot, HabitCompletion fact, Integer goal, boolean extra) {
        return new HabitHistoryEntry(date, fact != null, slot, fact == null ? 0 : fact.getQuantity(),
                fact == null ? null : fact.getNote(), goal, extra);
    }

    private HabitOnDateResponse toOnDateResponse(Habit habit, LocalDate date, Map<CompletionKey, HabitCompletion> facts) {
        Plan plan = habit.planOn(date);
        List<TimeOfDayCompletion> slots = plan.slots().stream()
                .map(slot -> new TimeOfDayCompletion(slot, facts.containsKey(new CompletionKey(date, slot)))).toList();
        boolean completed = slots.isEmpty() ? facts.containsKey(new CompletionKey(date, null))
                : slots.stream().allMatch(TimeOfDayCompletion::completed);
        var details = facts.values().stream().map(fact -> entry(date, fact.getTimeOfDay(), fact, plan.weeklyGoal(), false)).toList();
        return new HabitOnDateResponse(habit.getId(), habit.getName(), habit.getStartDate(), plan.frequency(),
                plan.weekdays(), date, completed, habit.getType(), plan.slots(), slots, plan.weeklyGoal(), details);
    }

    private List<DayOfWeek> sortedWeekdays(Habit habit) {
        return habit.getType() == ActivityType.TASK ? List.of() : habit.getWeekdays().stream().sorted().toList();
    }

    private List<TimeOfDay> sortedTimeOfDay(Habit habit) {
        return habit.getTimeOfDay().stream().sorted().toList();
    }

    private LocalDate today() {
        return LocalDate.now(clock);
    }

    private record CompletionKey(LocalDate date, TimeOfDay timeOfDay) {
    }
}
