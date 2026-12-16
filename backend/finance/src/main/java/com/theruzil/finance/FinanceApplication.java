package com.theruzil.finance;

import java.time.Clock;
import java.time.ZoneId;
import org.springframework.context.annotation.Bean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class FinanceApplication {

	@Bean
	Clock financeClock(@Value("${finance.time-zone:Europe/Moscow}") String zone) {
		return Clock.system(ZoneId.of(zone));
	}

	public static void main(String[] args) {
		SpringApplication.run(FinanceApplication.class, args);
	}

}
