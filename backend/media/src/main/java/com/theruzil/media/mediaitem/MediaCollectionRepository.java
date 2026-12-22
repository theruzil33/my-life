package com.theruzil.media.mediaitem;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MediaCollectionRepository extends JpaRepository<MediaCollection, Long> {
    List<MediaCollection> findByUserIdOrderByNameKey(Long userId);
    Optional<MediaCollection> findByIdAndUserId(Long id, Long userId);
}
