package dev.interruptor.demo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;

import dev.interruptor.audit.AuditEventRepository;
import dev.interruptor.evaluation.Rule;
import dev.interruptor.flags.FlagResponse;
import dev.interruptor.flags.FlagService;
import dev.interruptor.projects.ProjectService;
import dev.interruptor.users.AppUser;
import dev.interruptor.users.AppUserRepository;
import dev.interruptor.users.Role;
import dev.interruptor.users.UserService;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/** Contexto próprio, com banco vazio, para ver o que o seeder cria na primeira subida. */
@SpringBootTest
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "interruptor.demo-data=true",
        "spring.datasource.url=jdbc:h2:mem:seeder;DB_CLOSE_DELAY=-1"})
class DemoDataSeederTest {

    @Autowired
    private DemoDataSeeder seeder;
    @Autowired
    private ProjectService projects;
    @Autowired
    private FlagService flags;
    @Autowired
    private AppUserRepository users;
    @Autowired
    private AuditEventRepository audit;
    @MockitoSpyBean
    private UserService accounts;

    @Test
    void criaProjetoEExatamenteCincoFlags() {
        assertThat(projects.list()).extracting(p -> p.getKey()).containsExactly("loja-exemplo");
        assertThat(flags.list("loja-exemplo")).extracting(FlagResponse::key)
                .containsExactlyInAnyOrder("banner-promocao", "novo-checkout", "frete-gratis", "avaliacoes", "tema-escuro");
    }

    @Test
    void novoCheckoutEmProducaoTemRegraDePaisERollout50() {
        FlagResponse.ConfigResponse production = flags.get("loja-exemplo", "novo-checkout").environments().get("production");

        assertThat(production.enabled()).isTrue();
        assertThat(production.rolloutPercentage()).isEqualTo(50);
        assertThat(production.rules()).containsExactly(new Rule("country", "in", List.of("BR", "PT")));
    }

    @Test
    void configuracaoDosOutrosAmbientes() {
        assertThat(flags.get("loja-exemplo", "tema-escuro").environments().get("development").enabled()).isTrue();
        assertThat(flags.get("loja-exemplo", "tema-escuro").environments().get("staging").enabled()).isFalse();
        assertThat(flags.get("loja-exemplo", "frete-gratis").environments().get("production").enabled()).isFalse();
        FlagResponse.ConfigResponse avaliacoes = flags.get("loja-exemplo", "avaliacoes").environments().get("production");
        assertThat(avaliacoes.defaultValue()).isFalse();
        assertThat(avaliacoes.rules()).containsExactly(new Rule("plan", "equals", List.of("pro")));
        assertThat(flags.get("loja-exemplo", "tema-escuro").environments().get("production").rolloutPercentage()).isEqualTo(25);
    }

    @Test
    void usuarioLeitorEViewer() {
        assertThat(users.findByUsername("leitor")).get().extracting(AppUser::getRole).isEqualTo(Role.VIEWER);
    }

    @Test
    void auditoriaRegistraAdminComoAtor() {
        assertThat(audit.findAll()).isNotEmpty().extracting(e -> e.getActor()).contains("admin");
    }

    @Test
    void rodarDeNovoNaoDuplicaNada() {
        int flagsBefore = flags.list("loja-exemplo").size();
        long eventsBefore = audit.count();

        seeder.run(null);

        assertThat(projects.list()).hasSize(1);
        assertThat(flags.list("loja-exemplo")).hasSize(flagsBefore);
        assertThat(audit.count()).isEqualTo(eventsBefore);
    }

    /** Pela metade, os dados ficariam assim para sempre: na subida seguinte já existe um projeto, e nada mais é criado. */
    @Test
    void seFalharNoMeioNaoSobraNadaEAProximaSubidaCriaTudo() {
        projects.delete("loja-exemplo");
        users.delete(users.findByUsername("leitor").orElseThrow());
        doThrow(new IllegalStateException("caiu no meio")).when(accounts).create(eq("leitor"), any(), any());

        assertThatThrownBy(() -> seeder.run(null)).hasMessage("caiu no meio");
        assertThat(projects.list()).isEmpty();

        reset(accounts);
        seeder.run(null);
        assertThat(flags.list("loja-exemplo")).hasSize(5);
        assertThat(users.existsByUsername("leitor")).isTrue();
    }
}
