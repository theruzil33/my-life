package com.theruzil.media.mediaitem;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface MediaItemRepository extends JpaRepository<MediaItem, Long> {

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update MediaItem m set m.collectionId = null, m.collectionPosition = null "
            + "where m.userId = :userId and m.collectionId = :id")
    void detachCollection(Long userId, Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    List<MediaItem> findByUserIdAndIdInOrderByIdAsc(Long userId, Collection<Long> ids);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    List<MediaItem> findByUserIdAndCollectionIdAndTypeOrderByIdAsc(Long userId, Long collectionId, MediaKind type);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<MediaItem> findByIdAndUserIdAndCollectionId(Long id, Long userId, Long collectionId);

    Optional<MediaItem> findByIdAndUserId(Long id, Long userId);

    List<MediaItem> findByUserIdOrderByIdAsc(Long userId);

    List<MediaItem> findByUserIdAndTypeOrderByIdAsc(Long userId, MediaKind type);
}
