package com.theruzil.finance.loan;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.Pattern;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;
import com.theruzil.finance.balance.InvalidBalanceDataException;
import static com.theruzil.finance.loan.Schedule.require;

@Component
public class SberPdf {
    private static final List<String> MONTHS = List.of("января","февраля","марта","апреля","мая","июня",
            "июля","августа","сентября","октября","ноября","декабря");
    private static final String MONEY = "([0-9 ]{1,32}, *[0-9]{2}) *(?:₽|руб[.])";
    private static final Pattern ENTRY = Pattern.compile("(?m)^(?:(20[0-9]{2})|([0-9]{1,2}) +([а-я]+) *[-−–] *"
            + MONEY + "|Остаток *" + MONEY + "|Общая сумма к погашению *" + MONEY + "|" + MONEY + ") *$");
    private static final Pattern KEY = Pattern.compile("/loans/details/([0-9]{1,40})/schedule");
    private final ExecutorService pool = new ThreadPoolExecutor(0, 2, 20, TimeUnit.SECONDS,
            new SynchronousQueue<>(), r -> { var t = new Thread(r,"loan-pdf"); t.setDaemon(true); return t; });

    static BigDecimal money(String s) {
        return new BigDecimal(s.replace(" ","").replace(',','.'));
    }

    public Schedule read(MultipartFile file) {
        require(file != null && file.getSize() > 0 && file.getSize() <= 5_242_880, "Выберите PDF до 5 МБ");
        try {
            var bytes = file.getBytes();
            var job = pool.submit(() -> extract(bytes));
            try {
                return job.get(12,TimeUnit.SECONDS);
            } finally {
                job.cancel(true);
            }
        } catch (ExecutionException ex) {
            if (ex.getCause() instanceof InvalidBalanceDataException error) throw error;
            throw new InvalidBalanceDataException("Не удалось прочитать PDF Сбера. Проверьте формат и даты");
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new InvalidBalanceDataException("Разбор прерван");
        } catch (IOException | TimeoutException | RejectedExecutionException ex) {
            throw new InvalidBalanceDataException("PDF не обработан за отведённое время. Повторите попытку");
        }
    }

    private Schedule extract(byte[] bytes) throws IOException {
        try (var doc = Loader.loadPDF(bytes)) {
            require(doc.getNumberOfPages() <= 120, "Лимит 120 страниц");
            String text = extractText(doc, false);
            try {
                return parse(text);
            } catch (InvalidBalanceDataException | java.time.DateTimeException original) {
                // Some Sber exports paint rows out of order near page breaks.
                String visual = extractText(doc, true);
                try {
                    return parse(visual);
                } catch (InvalidBalanceDataException | java.time.DateTimeException ignored) {
                    throw original;
                }
            }
        }
    }

    private String extractText(org.apache.pdfbox.pdmodel.PDDocument doc, boolean sortByPosition) throws IOException {
        var text = new java.io.StringWriter() {
            @Override public void write(String value, int offset, int length) {
                check(length);
                super.write(value,offset,length);
            }
            @Override public void write(String value) {
                check(value.length());
                super.write(value);
            }
            private void check(int length) {
                require(!Thread.currentThread().isInterrupted() && getBuffer().length()+length<=500000,
                        "Превышен лимит текста или времени разбора");
            }
        };
        var stripper = new PDFTextStripper();
        stripper.setSortByPosition(sortByPosition);
        stripper.writeText(doc,text);
        return text.toString();
    }

    Schedule parse(String text) {
        require(text.length() <= 500000 && text.contains("График платежей")
                && text.contains("Основной долг") && text.contains("Проценты"),
                "Нет текстового графика Сбера с итогами. Вставьте строки вручную");
        var key = KEY.matcher(text);
        // Keep only an opaque identifier, never the bank URL.
        String id = key.find() ? UUID.nameUUIDFromBytes(key.group(1).getBytes(StandardCharsets.UTF_8)).toString() : null;
        var entries = ENTRY.matcher(text.replaceAll("[\\p{Zs}\\t]"," ").replaceAll("(?m)^ +",""));
        var rows = new ArrayList<Schedule.Row>();
        var totals = new ArrayList<BigDecimal>();
        BigDecimal sum = null, amount = null;
        int year = 0;
        LocalDate date = null;
        while (entries.find()) {
            if (entries.group(1) != null) year = Integer.parseInt(entries.group(1));
            else if (entries.group(2) != null) {
                require(year > 0 && amount == null, "Пропущен год или остаток");
                date = LocalDate.of(year, MONTHS.indexOf(entries.group(3))+1, Integer.parseInt(entries.group(2)));
                amount = money(entries.group(4));
            } else if (entries.group(5) != null) {
                require(amount != null, "Не найдена дата платежа");
                rows.add(new Schedule.Row(date, amount, money(entries.group(5))));
                amount = null;
            } else if (entries.group(6) != null) sum = money(entries.group(6));
            else totals.add(money(entries.group(7)));
        }
        require(amount == null && totals.size() == 2 && sum != null, "Не найден полный график с итогами");
        var result = new Schedule(id, totals.get(0), rows);
        require(result.validate().compareTo(sum) == 0 && sum.subtract(result.original()).compareTo(totals.get(1)) == 0,
                "Суммы платежей, долга и процентов не сходятся");
        return result;
    }
}
