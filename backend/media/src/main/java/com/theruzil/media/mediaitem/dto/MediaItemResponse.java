package com.theruzil.media.mediaitem.dto;

import java.util.List;

import com.theruzil.media.mediaitem.MediaStatus;
import com.theruzil.media.mediaitem.MediaKind;

public record MediaItemResponse(Long id, MediaKind type, String title, String description,
        MediaStatus status, String cover, Integer rating, List<String> seasons,
        Long collectionId, Integer collectionPosition) {
}
