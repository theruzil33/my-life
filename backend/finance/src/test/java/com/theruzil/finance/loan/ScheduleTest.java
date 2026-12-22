package com.theruzil.finance.loan;

import static org.assertj.core.api.Assertions.*;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import java.io.*;
import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.springframework.mock.web.MockMultipartFile;

class ScheduleTest {
    @Test void periodEdges() {
        for (String pair:new String[]{"2026-12-04 2026-12-05","2026-12-05 2026-12-20",
                "2026-12-19 2026-12-20","2026-12-20 2027-01-05"})
            assertThat(LoanController.boundary(LocalDate.parse(pair.substring(0,10)))).isEqualTo(pair.substring(11));
    }

    private static final String TEXT="""
                График платежей
                2026
                10 декабря - 1 050 ,21 ₽
                Остаток 1 000,00 ₽
                /loans/details/123/schedule 1/2
                2027
                10 января - 1 005,00 ₽
                Остаток 0,00 ₽
                Общая сумма к погашению 2 055,21 ₽
                Основной долг
                2 000,00 ₽
                Проценты
                55,21 ₽
                """;

    @Test void multiPageText() {
        var pdf=new SberPdf();
        String text=TEXT;
        var schedule=pdf.parse(text);
        assertThat(schedule.rows()).hasSize(2);
        assertThat(schedule.rows().get(1).date()).isEqualTo("2027-01-10");
        assertThat(schedule.key()).isNotNull();
        assertThatThrownBy(()->pdf.parse(text.replace("55,21","55,22"))).hasMessageContaining("сходятся");
        assertThatThrownBy(()->pdf.read(new MockMultipartFile("file",new byte[5242881]))).hasMessageContaining("5 МБ");
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(booleans = {false, true})
    void syntheticDocument(boolean outOfOrder) throws IOException {
        var fonts=java.util.List.of("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
                "/System/Library/Fonts/Supplemental/Arial.ttf","C:/Windows/Fonts/arial.ttf");
        var path=fonts.stream().map(File::new).filter(File::isFile).findFirst();
        org.junit.jupiter.api.Assumptions.assumeTrue(path.isPresent(),"Требуется шрифт с кириллицей");
        var output=new ByteArrayOutputStream();
        try (var doc=new PDDocument()) {
            var font=PDType0Font.load(doc,path.get());
            for (var section:outOfOrder ? new String[]{TEXT} : TEXT.split("(?=2027)")) {
                var page=new PDPage();
                doc.addPage(page);
                try (var stream=new PDPageContentStream(doc,page)) {
                    var lines=section.lines().toList();
                    var order=new java.util.ArrayList<>(java.util.stream.IntStream.range(0,lines.size()).boxed().toList());
                    if (outOfOrder) {
                        // Draw January before December while keeping the displayed positions intact.
                        java.util.Collections.rotate(order.subList(2,8),3);
                    }
                    for (int i:order) {
                        stream.beginText();
                        stream.setFont(font,12);
                        stream.newLineAtOffset(20,760-16*i);
                        stream.showText(lines.get(i).replace("₽","руб.").replace((char)160, (char)32));
                        stream.endText();
                    }
                }
            }
            doc.save(output);
        }
        var result=new SberPdf().read(new MockMultipartFile("file",output.toByteArray()));
        assertThat(result.rows()).hasSize(2);
        assertThat(result.validate()).isEqualByComparingTo("2055.21");
    }
}
