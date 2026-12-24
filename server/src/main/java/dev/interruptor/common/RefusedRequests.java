package dev.interruptor.common;

import java.io.IOException;
import org.apache.catalina.connector.Request;
import org.apache.catalina.connector.Response;
import org.apache.catalina.valves.ErrorReportValve;
import org.springframework.boot.tomcat.ConfigurableTomcatWebServerFactory;
import org.springframework.boot.web.server.WebServerFactoryCustomizer;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Alguns pedidos o Tomcat recusa sozinho, como um com {@code %00} no endereço. Eles não chegam nem ao
 * {@link FallbackErrorController}, e a resposta seria uma página do Tomcat, em inglês.
 */
@Component
class RefusedRequests implements WebServerFactoryCustomizer<ConfigurableTomcatWebServerFactory> {

    private final JsonMapper json;

    RefusedRequests(JsonMapper json) {
        this.json = json;
    }

    /** Entra depois da válvula de erros do Spring Boot, então responde antes dela, que só escreve em resposta vazia. */
    @Override
    public void customize(ConfigurableTomcatWebServerFactory factory) {
        factory.addContextCustomizers(context -> context.getParent().getPipeline().addValve(new ProblemValve()));
    }

    private class ProblemValve extends ErrorReportValve {

        @Override
        protected void report(Request request, Response response, Throwable error) {
            if (response.getStatus() < 400 || response.getContentWritten() > 0 || !response.setErrorReported()) return;
            HttpStatus status = HttpStatus.valueOf(response.getStatus());
            try {
                response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
                response.getOutputStream().write(json.writeValueAsBytes(
                        ApiExceptionHandler.problem(status, ApiExceptionHandler.genericDetail(status))));
                response.finishResponse();
            } catch (IOException e) {
                // Quem fez o pedido já foi embora.
            }
        }
    }
}
