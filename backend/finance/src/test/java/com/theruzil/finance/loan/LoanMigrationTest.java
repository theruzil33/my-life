package com.theruzil.finance.loan;

import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import static org.assertj.core.api.Assertions.*;

class LoanMigrationTest {
    @Test void existingHistoryIsUntouched() {
        var ds=new DriverManagerDataSource(System.getProperty("loan.test.url",
                "jdbc:h2:mem:"+UUID.randomUUID()+";MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"),
                System.getProperty("loan.test.user","sa"),System.getProperty("loan.test.password",""));
        var schema="migration_"+UUID.randomUUID().toString().replace("-","");
        var config=Flyway.configure().dataSource(ds).schemas(schema).defaultSchema(schema);
        config.target("10").load().migrate();
        ds.setSchema(schema);
        var db=new JdbcTemplate(ds);
        db.update("INSERT INTO finance_accounts(user_id,name,starting_balance) VALUES(1,'Основной',1000)");
        db.update("""
                INSERT INTO finance_categories(user_id,name,type,created_at,updated_at,sort_order)
                VALUES(1,'Кредиты','EXPENSE',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,0)
                """);
        db.update("""
                INSERT INTO finance_operations(user_id,account_id,category_id,operation_date,amount,created_at,updated_at)
                VALUES(1,1,1,CURRENT_DATE,125,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
                """);
        config.target("latest").load().migrate();
        assertThat(db.queryForObject("SELECT count(*) FROM finance_operations WHERE due_id IS NULL",Integer.class)).isOne();
        assertThat(db.queryForObject("SELECT sum(delta) FROM finance_entries",Integer.class)).isEqualTo(-125);
        assertThat(db.queryForObject("SELECT count(*) FROM loan_settings",Integer.class)).isZero();
    }
}
