ALTER TABLE media_items DROP CONSTRAINT ck_media_items_type;
ALTER TABLE media_items ADD CONSTRAINT ck_media_items_type
    CHECK (type IN ('FILM', 'SERIES', 'BOOK', 'GAME'));
ALTER TABLE media_items ADD COLUMN cover TEXT;
