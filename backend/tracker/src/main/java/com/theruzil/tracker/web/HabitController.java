package com.theruzil.tracker.web;

import java.time.LocalDate;
import java.util.List;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.theruzil.tracker.habit.ActivityType;
import com.theruzil.tracker.habit.ActivityState;
import com.theruzil.tracker.habit.dto.CompletionDetails;
import com.theruzil.tracker.habit.HabitService;
import com.theruzil.tracker.habit.TimeOfDay;
import com.theruzil.tracker.habit.dto.HabitHistoryResponse;
import com.theruzil.tracker.habit.dto.HabitOnDateResponse;
import com.theruzil.tracker.habit.dto.HabitRequest;
import com.theruzil.tracker.habit.dto.HabitResponse;

@RestController
@RequestMapping("/habits")
public class HabitController {

    private final HabitService habitService;

    public HabitController(HabitService habitService) {
        this.habitService = habitService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public HabitResponse create(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId,
            @RequestBody HabitRequest request) {
        return habitService.create(userId, request);
    }

    @PutMapping("/{id}")
    public HabitResponse update(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId,
            @PathVariable Long id, @RequestBody HabitRequest request) {
        return habitService.update(userId, id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId, @PathVariable Long id) {
        habitService.delete(userId, id);
    }

    @GetMapping
    public List<HabitOnDateResponse> listOnDate(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) ActivityType type) {
        return habitService.listOnDate(userId, date, type);
    }

    @GetMapping("/catalog")
    public List<HabitResponse> catalog(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId) {
        return habitService.catalog(userId);
    }

    @PutMapping("/{id}/state")
    public HabitResponse changeState(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId,
            @PathVariable Long id, @RequestParam ActivityState state) {
        return habitService.changeState(userId, id, state);
    }

    @GetMapping("/history/all")
    public List<HabitHistoryResponse> allHistory(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId) {
        return habitService.allHistory(userId);
    }

    @GetMapping("/history")
    public List<HabitHistoryResponse> history(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return habitService.history(userId, from, to);
    }

    @PutMapping("/{id}/completions/{date}")
    public HabitOnDateResponse markCompleted(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId,
            @PathVariable Long id, @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) TimeOfDay timeOfDay) {
        return habitService.markCompleted(userId, id, date, timeOfDay);
    }

    @PutMapping("/{id}/completions/{date}/details")
    public HabitOnDateResponse describe(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId,
            @PathVariable Long id, @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) TimeOfDay timeOfDay, @RequestBody CompletionDetails details) {
        return habitService.describe(userId, id, date, timeOfDay, details);
    }

    @DeleteMapping("/{id}/completions/{date}")
    public HabitOnDateResponse unmarkCompleted(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId,
            @PathVariable Long id, @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) TimeOfDay timeOfDay) {
        return habitService.unmarkCompleted(userId, id, date, timeOfDay);
    }
}
