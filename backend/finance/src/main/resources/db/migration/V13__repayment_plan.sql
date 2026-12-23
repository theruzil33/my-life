CREATE TABLE repayment_plans (
    user_id BIGINT PRIMARY KEY REFERENCES loan_settings(user_id),
    monthly NUMERIC(19,2) NOT NULL CHECK(monthly > 0),
    last_loan BIGINT,
    FOREIGN KEY(user_id,last_loan) REFERENCES loans(user_id,id)
);
CREATE TABLE repayment_bonuses (
    user_id BIGINT NOT NULL REFERENCES repayment_plans(user_id),
    payment_date DATE NOT NULL,
    amount NUMERIC(19,2) NOT NULL CHECK(amount > 0),
    PRIMARY KEY(user_id,payment_date)
);
