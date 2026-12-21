package com.theruzil.media.web;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import com.theruzil.media.mediaitem.MediaCollectionRepository;
import com.theruzil.media.mediaitem.MediaItemRepository;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class MediaCollectionControllerTest {
    private static final String USER = UserIdFilter.USER_ID_HEADER;
    @Autowired MockMvc mvc;
    @Autowired MediaCollectionRepository collections;
    @Autowired MediaItemRepository items;

    @Test
    void removesOnlyMembershipFromTheSpecifiedOwnersCollection() throws Exception {
        mvc.perform(post("/items").header(USER, 7).contentType(MediaType.APPLICATION_JSON).content("""
                {"type":"SERIES","title":"Dune","rating":9,"status":"IN_PROGRESS","seasons":["101"],
                 "collection":{"name":"Dune","position":3}}
                """)).andExpect(status().isCreated());
        var series = items.findByUserIdOrderByIdAsc(7L).get(0);
        Long id = series.getCollectionId();
        String path = "/collections/{id}/items/{itemId}";
        mvc.perform(delete(path, id, series.getId()).header(USER, 8)).andExpect(status().isNotFound());
        mvc.perform(delete(path, id + 1, series.getId()).header(USER, 7)).andExpect(status().isNotFound());
        mvc.perform(delete(path, id, series.getId()).header(USER, 7)).andExpect(status().isNoContent());
        items.flush();
        mvc.perform(get("/items").header(USER, 7))
                .andExpect(jsonPath("$[0].id").value(series.getId()))
                .andExpect(jsonPath("$[0].collectionId").doesNotExist())
                .andExpect(jsonPath("$[0].collectionPosition").doesNotExist())
                .andExpect(jsonPath("$[0].rating").value(9))
                .andExpect(jsonPath("$[0].status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$[0].seasons[0]").value("101"));
        mvc.perform(get("/collections").header(USER, 7)).andExpect(jsonPath("$[0].id").value(id));
    }

    @Test
    void reordersOnlyTheOwnersCompleteSection() throws Exception {
        mvc.perform(post("/collections").header(USER, 7).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Dune\"}")).andExpect(status().isCreated());
        Long id = collections.findByUserIdOrderByNameKey(7L).get(0).getId();
        for (String type : new String[] {"BOOK", "BOOK", "FILM"}) {
            mvc.perform(post("/items").header(USER, 7).contentType(MediaType.APPLICATION_JSON).content("""
                    {"type":"%s","title":"Dune","rating":8,"collection":{"id":%d,"position":5}}
                    """.formatted(type, id))).andExpect(status().isCreated());
        }
        var entries = items.findByUserIdOrderByIdAsc(7L);
        Long first = entries.get(0).getId();
        Long second = entries.get(1).getId();
        Long film = entries.get(2).getId();
        String path = "/collections/{id}/items/BOOK/order";
        String reversed = "[" + second + "," + first + "]";
        mvc.perform(put(path, id).header(USER, 8).contentType(MediaType.APPLICATION_JSON).content(reversed))
                .andExpect(status().isNotFound());
        mvc.perform(put(path, id).header(USER, 7).contentType(MediaType.APPLICATION_JSON).content(reversed))
                .andExpect(status().isNoContent());
        for (String invalid : new String[] {"[" + first + "]", "[" + first + "," + first + "]",
                "[" + first + "," + film + "]"}) {
            mvc.perform(put(path, id).header(USER, 7).contentType(MediaType.APPLICATION_JSON).content(invalid))
                    .andExpect(status().isBadRequest());
        }
        mvc.perform(get("/items").header(USER, 7))
                .andExpect(jsonPath("$[0].collectionPosition").value(2))
                .andExpect(jsonPath("$[1].collectionPosition").value(1))
                .andExpect(jsonPath("$[1].rating").value(8))
                .andExpect(jsonPath("$[2].collectionPosition").value(5));
    }

    @Test
    void addsMultipleTypesAndOnlyMovesFromExpectedSource() throws Exception {
        mvc.perform(post("/items").header(USER, 7).contentType(MediaType.APPLICATION_JSON).content("""
                {"type":"BOOK","title":"Dune","rating":9}
                """)).andExpect(status().isCreated());
        mvc.perform(post("/items").header(USER, 7).contentType(MediaType.APPLICATION_JSON).content("""
                {"type":"SERIES","title":"Dune","seasons":["101"],"collection":{"name":"Old","position":3}}
                """)).andExpect(status().isCreated());
        var entries = items.findByUserIdOrderByIdAsc(7L);
        Long book = entries.get(0).getId();
        Long series = entries.get(1).getId();
        Long source = entries.get(1).getCollectionId();
        mvc.perform(post("/collections").header(USER, 7).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Dune\"}")).andExpect(status().isCreated());
        Long target = collections.findByUserIdOrderByNameKey(7L).get(0).getId();
        mvc.perform(post("/collections/{id}/items", target).header(USER, 7)
                .contentType(MediaType.APPLICATION_JSON).content("""
                [{"id":%d},{"id":%d,"sourceCollectionId":%d}]
                """.formatted(book, series, source))).andExpect(status().isNoContent());
        mvc.perform(get("/items").header(USER, 7))
                .andExpect(jsonPath("$[0].collectionId").value(target))
                .andExpect(jsonPath("$[0].rating").value(9))
                .andExpect(jsonPath("$[1].collectionId").value(target))
                .andExpect(jsonPath("$[1].collectionPosition").doesNotExist())
                .andExpect(jsonPath("$[1].seasons[0]").value("101"));
        mvc.perform(post("/collections/{id}/items", source).header(USER, 7)
                .contentType(MediaType.APPLICATION_JSON).content("[{\"id\":" + book + "}]"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void rejectsWholeSelectionIfOneItemIsNotOwned() throws Exception {
        for (long user : new long[] {7, 8}) {
            mvc.perform(post("/items").header(USER, user).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"title\":\"Dune\",\"type\":\"FILM\"}")).andExpect(status().isCreated());
        }
        mvc.perform(post("/collections").header(USER, 7).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Dune\"}")).andExpect(status().isCreated());
        Long target = collections.findByUserIdOrderByNameKey(7L).get(0).getId();
        Long mine = items.findByUserIdOrderByIdAsc(7L).get(0).getId();
        Long other = items.findByUserIdOrderByIdAsc(8L).get(0).getId();
        mvc.perform(post("/collections/{id}/items", target).header(USER, 7)
                .contentType(MediaType.APPLICATION_JSON).content("""
                [{"id":%d},{"id":%d}]
                """.formatted(mine, other))).andExpect(status().isNotFound());
        mvc.perform(get("/items").header(USER, 7)).andExpect(jsonPath("$[0].collectionId").doesNotExist());
    }

    @Test
    void groupsAcrossTypesAndKeepsItemsAfterDeletion() throws Exception {
        mvc.perform(post("/items").header(USER, 7).contentType(MediaType.APPLICATION_JSON).content("""
                {"type":"BOOK","title":"Dune","collection":{"name":"Dune","position":1}}
                """)).andExpect(status().isCreated()).andExpect(jsonPath("$.collectionPosition").value(1));
        Long id = collections.findByUserIdOrderByNameKey(7L).get(0).getId();
        Long book = items.findByUserIdOrderByIdAsc(7L).get(0).getId();
        mvc.perform(post("/items").header(USER, 7).contentType(MediaType.APPLICATION_JSON).content("""
                {"type":"FILM","title":"Dune","collection":{"id":%d,"position":1}}
                """.formatted(id))).andExpect(status().isCreated());
        mvc.perform(put("/items/{id}", book).header(USER, 7).contentType(MediaType.APPLICATION_JSON).content("""
                {"title":"Dune","status":"COMPLETED","rating":9}
                """)).andExpect(jsonPath("$.collectionId").value(id));
        mvc.perform(put("/collections/{id}", id).header(USER, 7).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Дюна\"}")).andExpect(jsonPath("$.name").value("Дюна"));
        mvc.perform(delete("/collections/{id}", id).header(USER, 7)).andExpect(status().isNoContent());
        mvc.perform(get("/items").header(USER, 7)).andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].collectionId").doesNotExist())
                .andExpect(jsonPath("$[1].collectionPosition").doesNotExist())
                .andExpect(jsonPath("$[0].rating").value(9));
    }

    @Test
    void scopesCollectionsToOwner() throws Exception {
        mvc.perform(post("/collections").header(USER, 7).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\" Saga \"}")).andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Saga"));
        Long id = collections.findByUserIdOrderByNameKey(7L).get(0).getId();
        mvc.perform(get("/collections").header(USER, 8)).andExpect(jsonPath("$").isEmpty());
        mvc.perform(delete("/collections/{id}", id).header(USER, 8)).andExpect(status().isNotFound());
        mvc.perform(post("/items").header(USER, 8).contentType(MediaType.APPLICATION_JSON).content("""
                {"type":"GAME","title":"Saga","collection":{"id":%d}}
                """.formatted(id))).andExpect(status().isNotFound());
        mvc.perform(post("/items").header(USER, 7).contentType(MediaType.APPLICATION_JSON).content("""
                {"type":"GAME","title":"Saga","collection":{"id":%d,"position":1.5}}
                """.formatted(id))).andExpect(status().isBadRequest());
        mvc.perform(post("/collections").header(USER, 7).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"saga\"}")).andExpect(status().isBadRequest());
    }
}
