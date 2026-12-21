package dev.interruptor;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.boot.builder.SpringApplicationBuilder;

class ProfilesTest {

    /** Sem profile não há segredo nem senha de desenvolvimento: o servidor recusa subir. */
    @Test
    void withoutAProfileTheServerRefusesToStart() {
        SpringApplicationBuilder app = new SpringApplicationBuilder(InterruptorServerApplication.class);

        assertThatThrownBy(() -> app.run("--server.port=0", "--spring.datasource.url=jdbc:h2:mem:sem-profile").close())
                .rootCause().hasMessageContaining("INTERRUPTOR_JWT_SECRET");
    }
}
