package com.theruzil.finance.operation;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface OperationRepository extends JpaRepository<Operation, Long> {

    Optional<Operation> findByUserIdAndAccountIdAndCategoryIdAndOperationDateAndCsvEntryTrue(
            Long userId, Long accountId, Long categoryId, LocalDate operationDate);

    List<Operation> findByUserIdAndOperationDateOrderById(Long userId, LocalDate operationDate);

    List<Operation> findByUserIdAndOperationDateBetweenOrderById(Long userId, LocalDate from, LocalDate to);

    List<Operation> findByUserIdAndAccountIdAndOperationDateBetweenOrderById(Long userId, Long accountId,
                                                                            LocalDate from, LocalDate to);

    Optional<Operation> findByIdAndUserId(Long id, Long userId);

    boolean existsByCategoryId(Long categoryId);
}
