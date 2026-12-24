package dev.interruptor.common;

import static org.assertj.core.api.Assertions.assertThat;

import com.jayway.jsonpath.JsonPath;
import java.io.IOException;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;

/** O que o Tomcat recusa sozinho, antes de chegar ao Spring. Por socket: um cliente HTTP de verdade não envia isto. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class RefusedRequestTest {

    @LocalServerPort
    private int port;

    @ParameterizedTest
    @ValueSource(strings = {
            "GET /api/admin/projects/%00 HTTP/1.1",
            "GET /api/admin/projects/%2F HTTP/1.1",
            "GET /api/admin/projects/%zz HTTP/1.1",
            "GET /api/admin/projects/<a> HTTP/1.1",
            "GET /api/../.. HTTP/1.1"})
    void aRequestThatTomcatRefusesHasTheSameFormatAsTheOtherErrors(String requestLine) throws IOException {
        String response = send(requestLine + "\r\nHost: localhost\r\nConnection: close\r\n\r\n");
        String body = response.substring(response.indexOf("\r\n\r\n") + 4);

        assertThat(response).startsWith("HTTP/1.1 400").containsIgnoringCase("Content-Type: application/problem+json");
        assertThat(JsonPath.<String>read(body, "$.title")).isEqualTo("Pedido inválido");
        assertThat(JsonPath.<String>read(body, "$.detail")).contains("Confira o endereço");
    }

    private String send(String request) throws IOException {
        try (Socket socket = new Socket("localhost", port)) {
            socket.getOutputStream().write(request.getBytes(StandardCharsets.US_ASCII));
            return new String(socket.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
