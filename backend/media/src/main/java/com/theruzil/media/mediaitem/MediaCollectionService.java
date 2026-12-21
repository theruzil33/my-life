package com.theruzil.media.mediaitem;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.theruzil.media.mediaitem.dto.CollectionAssignment;

@Service
@Transactional
public class MediaCollectionService {
    private final MediaCollectionRepository collections;
    private final MediaItemRepository items;

    public MediaCollectionService(MediaCollectionRepository collections, MediaItemRepository items) {
        this.collections = collections;
        this.items = items;
    }

    @Transactional(readOnly = true)
    public List<MediaCollection> list(Long userId) {
        return collections.findByUserIdOrderByNameKey(userId);
    }

    public MediaCollection create(Long userId, String name) {
        return save(new MediaCollection(userId, name));
    }

    public MediaCollection rename(Long userId, Long id, String name) {
        MediaCollection collection = require(userId, id);
        collection.rename(name);
        return save(collection);
    }

    public void delete(Long userId, Long id) {
        MediaCollection collection = require(userId, id);
        items.detachCollection(userId, id);
        collections.delete(collection);
    }

    public record Selection(Long id, Long sourceCollectionId) {}

    public void addItems(Long userId, Long id, List<Selection> selections) {
        require(userId, id);
        if (selections == null || selections.isEmpty()) {
            throw new InvalidMediaDataException("Выберите записи для добавления.");
        }
        Map<Long, Long> sources = new HashMap<>();
        for (Selection selection : selections) {
            if (selection == null || selection.id() == null || sources.containsKey(selection.id())) {
                throw new InvalidMediaDataException("Проверьте список выбранных записей.");
            }
            sources.put(selection.id(), selection.sourceCollectionId());
        }
        List<MediaItem> selected = items.findByUserIdAndIdInOrderByIdAsc(userId, sources.keySet());
        if (selected.size() != sources.size()) {
            throw new MediaItemNotFoundException("Одна из записей не найдена.");
        }
        for (MediaItem item : selected) {
            if (id.equals(item.getCollectionId())) {
                continue;
            }
            if (!Objects.equals(item.getCollectionId(), sources.get(item.getId()))) {
                throw new InvalidMediaDataException("Состав коллекций изменился. Обновите список и повторите выбор.");
            }
            item.assignCollection(id, null);
        }
    }

    public void assign(MediaItem item, CollectionAssignment assignment) {
        if (assignment == null) {
            return;
        }
        Integer position = assignment.checkedPosition();
        Long id = assignment.id();
        if (assignment.name() != null && id == null) {
            id = create(item.getUserId(), assignment.name()).getId();
        } else if (id != null && assignment.name() == null) {
            require(item.getUserId(), id);
        } else if (id != null || position != null) {
            throw new InvalidMediaDataException("Выберите одну коллекцию.");
        }
        item.assignCollection(id, position);
    }

    private MediaCollection require(Long userId, Long id) {
        return collections.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new MediaItemNotFoundException("Коллекция не найдена."));
    }

    private MediaCollection save(MediaCollection collection) {
        try {
            return collections.saveAndFlush(collection);
        } catch (DataIntegrityViolationException ex) {
            throw new InvalidMediaDataException("Коллекция с таким названием уже есть.");
        }
    }
}
