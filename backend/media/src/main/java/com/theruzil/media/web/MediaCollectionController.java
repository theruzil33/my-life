package com.theruzil.media.web;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import com.theruzil.media.mediaitem.MediaCollection;
import com.theruzil.media.mediaitem.MediaKind;
import com.theruzil.media.mediaitem.MediaCollectionService;

@RestController
@RequestMapping("/collections")
public class MediaCollectionController {
    public record NameRequest(String name) {}

    private final MediaCollectionService service;

    public MediaCollectionController(MediaCollectionService service) {
        this.service = service;
    }

    @GetMapping
    public List<MediaCollection> list(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId) {
        return service.list(userId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public MediaCollection create(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId,
            @RequestBody NameRequest request) {
        return service.create(userId, request.name());
    }

    @PutMapping("/{id}")
    public MediaCollection rename(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId,
            @PathVariable Long id, @RequestBody NameRequest request) {
        return service.rename(userId, id, request.name());
    }

    @PostMapping("/{id}/items")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void addItems(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId,
            @PathVariable Long id, @RequestBody List<MediaCollectionService.Selection> selections) {
        service.addItems(userId, id, selections);
    }

    @PutMapping("/{id}/items/{type}/order")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reorder(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId,
            @PathVariable Long id, @PathVariable MediaKind type, @RequestBody List<Long> orderedIds) {
        service.reorder(userId, id, type, orderedIds);
    }

    @DeleteMapping("/{id}/items/{itemId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeItem(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId,
            @PathVariable Long id, @PathVariable Long itemId) {
        service.removeItem(userId, id, itemId);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@RequestAttribute(UserIdFilter.USER_ID_ATTRIBUTE) Long userId, @PathVariable Long id) {
        service.delete(userId, id);
    }
}
