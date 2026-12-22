package com.theruzil.media.mediaitem;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Base64;

import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;

final class MediaCover {
    private static final String PREFIX = "data:image/jpeg;base64,";

    private MediaCover() {
    }

    static String validate(String cover) {
        if (cover == null || cover.isEmpty()) {
            return null;
        }
        if (!cover.startsWith(PREFIX) || cover.length() > 350_000) {
            throw new InvalidMediaDataException("Invalid cover format or size");
        }
        var reader = ImageIO.getImageReadersByFormatName("JPEG").next();
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(
                Base64.getDecoder().decode(cover.substring(PREFIX.length()))))) {
            reader.setInput(input);
            if (reader.getWidth(0) > 360 || reader.getHeight(0) > 540) {
                throw new InvalidMediaDataException("Cover exceeds 360 x 540 pixels");
            }
            reader.read(0);
            return cover;
        }
        catch (IOException | IllegalArgumentException ex) {
            throw new InvalidMediaDataException("Invalid JPEG cover");
        }
        finally {
            reader.dispose();
        }
    }
}
