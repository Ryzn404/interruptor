package dev.interruptor.demo;

import dev.interruptor.evaluation.Rule;
import dev.interruptor.flags.FlagService;
import dev.interruptor.flags.FlagService.ConfigPatch;
import dev.interruptor.projects.ProjectService;
import dev.interruptor.security.SecurityProperties;
import dev.interruptor.users.Role;
import dev.interruptor.users.UserService;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Dados de exemplo para o painel em desenvolvimento. Só semeia se ainda não existe nenhum projeto. */
@Component
@Order(10)
@ConditionalOnProperty(prefix = "interruptor", name = "demo-data", havingValue = "true")
class DemoDataSeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoDataSeeder.class);

    private static final String PROJECT = "loja-exemplo";

    private final ProjectService projects;
    private final FlagService flags;
    private final UserService users;
    private final SecurityProperties properties;

    DemoDataSeeder(ProjectService projects, FlagService flags, UserService users, SecurityProperties properties) {
        this.projects = projects;
        this.flags = flags;
        this.users = users;
        this.properties = properties;
    }

    /** Tudo ou nada: com o exemplo pela metade, a próxima subida acharia o projeto e não criaria o que falta. */
    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (!projects.list().isEmpty()) return;

        // A auditoria usa o usuário autenticado; aqui o ator é o admin configurado.
        SecurityContext previous = SecurityContextHolder.getContext();
        SecurityContext seeding = SecurityContextHolder.createEmptyContext();
        seeding.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                properties.adminUsername(), null, AuthorityUtils.createAuthorityList("ROLE_ADMIN")));
        SecurityContextHolder.setContext(seeding);
        try {
            seed();
        } finally {
            SecurityContextHolder.setContext(previous);
        }
        if (!users.exists("leitor")) users.create("leitor", "leitor123", Role.VIEWER);
        log.info("Dados de exemplo criados: projeto '{}' com 5 flags e o usuário 'leitor'.", PROJECT);
    }

    private void seed() {
        projects.create(PROJECT, "Loja Exemplo");
        flags.create(PROJECT, "banner-promocao", "Banner de promoção", "Exibe o banner da promoção da semana na home.");
        flags.create(PROJECT, "novo-checkout", "Novo checkout", "Fluxo de compra em uma única página.");
        flags.create(PROJECT, "frete-gratis", "Frete grátis", "Frete grátis para compras acima do valor mínimo.");
        flags.create(PROJECT, "avaliacoes", "Avaliações de produtos", "Mostra notas e comentários nas páginas de produto.");
        flags.create(PROJECT, "tema-escuro", "Tema escuro", "Permite alternar para a interface escura.");

        List<String> all = List.of("banner-promocao", "novo-checkout", "frete-gratis", "avaliacoes", "tema-escuro");
        for (String flag : all) {
            patch(flag, "development", true, null, 100, null);
            if (!flag.equals("tema-escuro")) patch(flag, "staging", true, null, 100, null);
        }

        patch("banner-promocao", "production", true, null, 100, null);
        patch("novo-checkout", "production", true, null, 50, List.of(new Rule("country", "in", List.of("BR", "PT"))));
        patch("avaliacoes", "production", true, false, 100, List.of(new Rule("plan", "equals", List.of("pro"))));
        patch("tema-escuro", "production", true, null, 25, null);
        // frete-gratis continua desligada em production (configuração inicial).
    }

    private void patch(String flag, String env, boolean enabled, Boolean defaultValue, int rollout, List<Rule> rules) {
        flags.patchConfig(PROJECT, flag, env, new ConfigPatch(enabled, defaultValue, rollout, rules));
    }
}
