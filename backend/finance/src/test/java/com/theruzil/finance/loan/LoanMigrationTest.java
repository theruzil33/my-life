package com.theruzil.finance.loan;

import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import com.zaxxer.hikari.HikariDataSource;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import static org.assertj.core.api.Assertions.*;

class LoanMigrationTest {
    @Test void existingHistoryIsUntouched() {
        var schema="migration_"+UUID.randomUUID().toString().replace("-","");
        try (var ds=new HikariDataSource()) {
            ds.setJdbcUrl(System.getProperty("loan.test.url",
                    "jdbc:h2:mem:"+UUID.randomUUID()+";MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE"));
            ds.setUsername(System.getProperty("loan.test.user","sa"));
            ds.setPassword(System.getProperty("loan.test.password",""));
            var config=Flyway.configure().dataSource(ds).schemas(schema).defaultSchema(schema);
            config.target("10").load().migrate();
            var fixtures=new DriverManagerDataSource(ds.getJdbcUrl(),ds.getUsername(),ds.getPassword());
            fixtures.setSchema(schema);
            var db=new JdbcTemplate(fixtures);

            db.update("INSERT INTO finance_accounts(user_id,name,starting_balance) VALUES(1,'Основной',1000)");
            db.update("""
                    INSERT INTO finance_categories(user_id,name,type,created_at,updated_at,sort_order)
                    VALUES(1,'Кредиты','EXPENSE',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,0)
                    """);
            db.update("""
                    INSERT INTO finance_operations(user_id,account_id,category_id,operation_date,amount,created_at,updated_at)
                    VALUES(1,1,1,CURRENT_DATE,125,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
                    """);
            config.target("11").load().migrate();
            for (int user=1;user<=3;user++) {
                if (user>1) {
                    db.update("INSERT INTO finance_accounts(user_id,name,starting_balance) VALUES(?,'Основной',1000)",user);
                    db.update("""
                            INSERT INTO finance_categories(user_id,name,type,created_at,updated_at,sort_order)
                            VALUES(?,'Кредиты','EXPENSE',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,0)
                            """,user);
                }
                db.update("""
                        INSERT INTO loan_settings(user_id,account_id,category_id,starts,run_at,enabled)
                        VALUES(?,?,?,CURRENT_DATE,TIME '09:00:00',TRUE)
                        """,user,user,user);
                db.update("INSERT INTO loans(user_id,name,kind,original,automatic) VALUES(?,'Сбер','LOAN',500,TRUE)",user);
                db.update("""
                        INSERT INTO loan_dues(user_id,loan_id,revision,due_date,amount,principal,kind,historical)
                        VALUES(?,?,1,CURRENT_DATE,125,100,?,?)
                        """,user,user,user==3?"ADJUST":"PLAN",user==1);
            }
            db.update("""
                    INSERT INTO finance_operations(user_id,account_id,category_id,operation_date,amount,created_at,updated_at,due_id)
                    VALUES(2,2,2,CURRENT_DATE,125,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,2)
                    """);
            config.target("latest").load().migrate();
            assertThat(db.queryForObject("SELECT count(*) FROM finance_operations WHERE due_id IS NULL",Integer.class)).isOne();
            assertThat(db.queryForObject("SELECT sum(delta) FROM finance_entries WHERE user_id=1",Integer.class)).isEqualTo(-125);
            assertThat(db.queryForList("SELECT start_locked FROM loan_settings ORDER BY user_id",Boolean.class))
                    .containsExactly(false,true,true);
        }
    }
}
