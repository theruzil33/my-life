package com.theruzil.finance.operation;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import com.theruzil.finance.account.*;
import com.theruzil.finance.category.CategoryRepository;
import com.theruzil.finance.category.Category;
import com.theruzil.finance.category.CategoryType;
import com.theruzil.finance.operation.dto.OperationRequest;

class OperationServiceTest {
    private final OperationRepository repo = mock(OperationRepository.class);
    private final TransferService transfers = mock(TransferService.class);
    private final CategoryRepository categories = mock(CategoryRepository.class);
    private final OperationService service = new OperationService(repo, categories,
            mock(Accounts.class), transfers);

    @Test
    void invalidAmountsAndIncompleteDatesRejectedBeforeWriting() {
        for (String amount : new String[]{"0","-1","1.005"}) {
            var data = new OperationRequest(1L, LocalDate.now(), new BigDecimal(amount), 2L, null, null);
            assertThatThrownBy(() -> service.save(1L,null,data)).isInstanceOf(InvalidOperationDataException.class);
        }
        assertThatThrownBy(() -> service.list(1L,LocalDate.now(),null,null))
                .isInstanceOf(InvalidOperationDataException.class);
        verifyNoInteractions(repo, transfers);
    }

    @Test
    void staleLinkCannotDeleteAnotherTransfer() {
        when(repo.findByIdAndUserId(4L,1L)).thenReturn(java.util.Optional.of(new Operation(1L,false)));
        assertThatThrownBy(() -> service.delete(1L,4L,5L)).isInstanceOf(Accounts.Conflict.class);
        verifyNoInteractions(transfers);
    }

    @Test
    void twoPurchasesCreateSeparateRowsAndNeverUseTheCsvLookup() {
        var category = new Category(1L, CategoryType.EXPENSE, "Еда", null, java.time.Instant.now());
        when(categories.findByIdAndUserId(8L,1L)).thenReturn(java.util.Optional.of(category));
        when(repo.save(any(Operation.class))).thenAnswer(call -> call.getArgument(0));
        var request = new OperationRequest(8L,LocalDate.now(),BigDecimal.ONE,4L,null,null);
        service.save(1L,null,request);
        service.save(1L,null,request);
        var saved = org.mockito.ArgumentCaptor.forClass(Operation.class);
        verify(repo,times(2)).save(saved.capture());
        assertThat(saved.getAllValues().get(0)).isNotSameAs(saved.getAllValues().get(1));
        verifyNoMoreInteractions(repo);
        verifyNoInteractions(transfers);
    }
}
