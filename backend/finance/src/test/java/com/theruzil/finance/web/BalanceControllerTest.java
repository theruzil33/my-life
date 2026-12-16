package com.theruzil.finance.web;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import com.theruzil.finance.balance.BalanceService;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class BalanceControllerTest {
    @Autowired MockMvc mvc;
    @Autowired BalanceService balances;

    @Test
    void accountSettingsAndValidation() throws Exception {
        mvc.perform(get("/balance")).andExpect(status().isUnauthorized());
        mvc.perform(get("/balance").header("X-User-Id", 20)).andExpect(jsonPath("$.totalBalance").value(0))
                .andExpect(jsonPath("$.accounts[0].main").value(true));
        var id = balances.get(20L).accounts().get(0).id();
        mvc.perform(put("/accounts/"+id).header("X-User-Id",20).contentType("application/json")
                .content("{\"name\":\"Банк\",\"startingBalance\":-10}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.balance").value(-10));
        mvc.perform(get("/balance").header("X-User-Id",21)).andExpect(jsonPath("$.accounts.length()").value(1))
                .andExpect(jsonPath("$.availableBalance").value(0));
        mvc.perform(post("/accounts/"+id+"/reconciliations").header("X-User-Id",20).contentType("application/json")
                .content("{\"expectedBalance\":0,\"actualBalance\":2}")).andExpect(status().isConflict());
        mvc.perform(post("/accounts").header("X-User-Id",20).contentType("application/json")
                .content("{\"name\":\"Банк\",\"startingBalance\":1.003}")).andExpect(status().isBadRequest());
    }
}
