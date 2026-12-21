package com.theruzil.media.mediaitem.dto;

import java.util.List;

import tools.jackson.databind.JsonNode;

public record MediaItemUpdateRequest(String title, String description, String status, String cover, String type,
        JsonNode rating, List<String> seasons, CollectionAssignment collection) {

    public MediaItemUpdateRequest(String title, String description, String status) {
        this(title, description, status, null, null, null, null, null);
    }
}
