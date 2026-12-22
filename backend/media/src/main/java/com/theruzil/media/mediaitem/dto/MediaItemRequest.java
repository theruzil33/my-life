package com.theruzil.media.mediaitem.dto;

import java.util.List;

import tools.jackson.databind.JsonNode;

public record MediaItemRequest(String type, String title, String description, String status, String cover,
        JsonNode rating, List<String> seasons, CollectionAssignment collection) {

    public MediaItemRequest(String type, String title, String description, String status) {
        this(type, title, description, status, null, null, null, null);
    }
}
