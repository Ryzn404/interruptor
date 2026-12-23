package dev.interruptor.security;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class LoginClientsTest {

    @ParameterizedTest
    @CsvSource({
        "127.0.0.1, ::1",
        "203.0.113.7, ::ffff:203.0.113.7",
        // Uma casa recebe uma rede /64 inteira: trocar o final do endereço não faz outra pessoa.
        "2001:db8:1:2::1, 2001:db8:1:2:ffff:ffff:ffff:9",
    })
    void twoWaysToWriteTheSamePlace(String one, String other) {
        assertThat(LoginClients.network(one)).isPresent().isEqualTo(LoginClients.network(other));
    }

    @Test
    void differentPlaces() {
        assertThat(LoginClients.network("203.0.113.7")).isNotEqualTo(LoginClients.network("203.0.113.8"));
        assertThat(LoginClients.network("2001:db8:1:2::1")).isNotEqualTo(LoginClients.network("2001:db8:1:3::1"));
    }

    /** Um nome viraria consulta ao DNS, escolhida por quem escreveu o cabeçalho. */
    @ParameterizedTest
    @ValueSource(strings = {"localhost", "example.com", "999.1.1.1", "1.2.3.4, 5.6.7.8", "g::1", "]", ""})
    void whatIsNotAnAddressIsIgnored(String text) {
        assertThat(LoginClients.network(text)).isEmpty();
    }
}
