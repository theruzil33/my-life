ALTER TABLE media_items ADD COLUMN rating INTEGER
    CONSTRAINT ck_media_items_rating CHECK (rating BETWEEN 1 AND 10);
