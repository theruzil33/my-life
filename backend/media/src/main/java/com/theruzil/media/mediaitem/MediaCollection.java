package com.theruzil.media.mediaitem;

import java.util.Locale;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "media_collections")
public class MediaCollection {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(name = "name_key", nullable = false, length = 360)
    private String nameKey;

    protected MediaCollection() {}

    MediaCollection(Long userId, String name) {
        this.userId = userId;
        rename(name);
    }

    void rename(String value) {
        if (value == null || value.isBlank() || value.strip().length() > 120) {
            throw new InvalidMediaDataException("Укажите название коллекции до 120 символов.");
        }
        name = value.strip();
        nameKey = name.toLowerCase(Locale.ROOT);
    }

    public Long getId() { return id; }
    public String getName() { return name; }
}
