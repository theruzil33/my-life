package com.theruzil.tracker.habit;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface HabitRepository extends JpaRepository<Habit, Long> {

    Optional<Habit> findByIdAndUserId(Long id, Long userId);

    @Query("select min(h.startDate) from Habit h where h.userId = :userId")
    Optional<LocalDate> findEarliestStartDate(@Param("userId") Long userId);

    List<Habit> findByUserIdAndTypeAndNameOrderById(Long userId, ActivityType type, String name);

    default List<Habit> findScheduledOn(Long userId, LocalDate date, ActivityType type) {
        return findStartedBy(userId, date).stream()
                .filter(habit -> type == null || type == habit.getType())
                .filter(habit -> habit.isScheduledOn(date))
                .toList();
    }

    @Query("""
            select h from Habit h
            where h.userId = :userId
              and h.startDate <= :to
            order by h.id
            """)
    List<Habit> findStartedBy(@Param("userId") Long userId, @Param("to") LocalDate to);
}
