package com.theruzil.media.mediaitem;

import java.time.Instant;
import java.util.List;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "media_items")
public class MediaItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false, length = 16)
    private MediaKind type;

    @Column(name = "title", nullable = false, length = 200)
    private String title;

    @Column(name = "description", length = 2000)
    private String description;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 16)
    private MediaStatus status;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(columnDefinition = "text")
    private String cover;

    private Integer rating;

    @Column(name = "collection_id")
    private Long collectionId;

    @Column(name = "collection_position")
    private Integer collectionPosition;

    public Long getCollectionId() { return collectionId; }
    public Integer getCollectionPosition() { return collectionPosition; }

    void assignCollection(Long id, Integer position) {
        collectionId = id;
        collectionPosition = position;
        updatedAt = Instant.now();
    }

    // One bit per episode, ordered by season. Keep progress if moved to films and back.
    @Column(columnDefinition = "text")
    private String seasons;

    public List<String> getSeasons() {
        return type == MediaKind.SERIES && seasons != null ? List.of(seasons.split(",")) : List.of();
    }

    void updateSeasons(List<String> values) {
        if (values == null) {
            return;
        }
        if (type != MediaKind.SERIES || values.size() > 100) {
            throw new InvalidMediaDataException("Only series can have up to 100 seasons");
        }
        for (String season : values) {
            if (season == null || !season.matches("[01]{1,1000}")) {
                throw new InvalidMediaDataException("Each season must contain 1 to 1000 episode flags");
            }
        }
        seasons = values.isEmpty() ? null : String.join(",", values);
    }

    public Integer getRating() {
        return rating;
    }

    void setRating(Integer rating) {
        this.rating = rating;
    }

    public String getCover() {
        return cover;
    }

    void setCover(String cover) {
        this.cover = cover;
    }

    void changeScreenType(MediaKind next) {
        if ((type == MediaKind.FILM || type == MediaKind.SERIES)
                && (next == MediaKind.FILM || next == MediaKind.SERIES)) {
            type = next;
        }
    }

    protected MediaItem() {
    }

    public MediaItem(Long userId, MediaKind type, String title, String description, MediaStatus status, Instant now) {
        this.userId = userId;
        this.type = type;
        this.title = title;
        this.description = description;
        this.status = status;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void edit(String title, String description, MediaStatus status, Instant now) {
        this.title = title;
        this.description = description;
        this.status = status;
        this.updatedAt = now;
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public MediaKind getType() {
        return type;
    }

    public String getTitle() {
        return title;
    }

    public String getDescription() {
        return description;
    }

    public MediaStatus getStatus() {
        return status;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
