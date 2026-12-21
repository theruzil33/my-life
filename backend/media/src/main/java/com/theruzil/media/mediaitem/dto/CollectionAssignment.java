package com.theruzil.media.mediaitem.dto;

import java.math.BigDecimal;

import com.theruzil.media.mediaitem.InvalidMediaDataException;

public record CollectionAssignment(Long id, String name, BigDecimal position) {
    public Integer checkedPosition() {
        if (position == null) {
            return null;
        }
        if (position.signum() <= 0 || position.compareTo(BigDecimal.valueOf(Integer.MAX_VALUE)) > 0
                || position.stripTrailingZeros().scale() > 0) {
            throw new InvalidMediaDataException("Номер должен быть целым и положительным.");
        }
        return position.intValueExact();
    }
}
