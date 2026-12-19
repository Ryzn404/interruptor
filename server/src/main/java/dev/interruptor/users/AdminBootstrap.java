package dev.interruptor.users;

import dev.interruptor.security.SecurityProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/** Cria o admin inicial a partir de INTERRUPTOR_ADMIN_USERNAME e INTERRUPTOR_ADMIN_PASSWORD. */
@Component
@Order(0)
class AdminBootstrap implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminBootstrap.class);

    private final UserService users;
    private final SecurityProperties properties;

    AdminBootstrap(UserService users, SecurityProperties properties) {
        this.users = users;
        this.properties = properties;
    }

    @Override
    public void run(ApplicationArguments args) {
        String username = properties.adminUsername();
        if (users.exists(username)) return;
        if (properties.adminPassword() == null || properties.adminPassword().isBlank()) {
            log.warn("Admin inicial não criado: defina INTERRUPTOR_ADMIN_PASSWORD.");
            return;
        }
        users.create(username, properties.adminPassword(), Role.ADMIN);
        log.info("Admin inicial '{}' criado.", username);
    }
}
