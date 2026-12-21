package dev.interruptor.client;

import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** API usada pelos SDKs. Cada chamada enxerga só o ambiente da chave de SDK. */
@RestController
@RequestMapping("/api/client")
public class ClientController {

    record EvaluateRequest(Map<String, Object> context, List<String> flagKeys) {}

    private final RulesetService rulesets;
    private final StreamRegistry streams;

    public ClientController(RulesetService rulesets, StreamRegistry streams) {
        this.rulesets = rulesets;
        this.streams = streams;
    }

    /** {@code ETag} é a versão do ambiente; com {@code If-None-Match} igual, 304 sem ler as flags. */
    @GetMapping("/ruleset")
    public ResponseEntity<RulesetService.Ruleset> ruleset(@AuthenticationPrincipal SdkPrincipal sdk,
            WebRequest request) {
        long version = rulesets.currentVersion(sdk.environmentId());
        String etag = "\"" + version + "\"";
        if (request.checkNotModified(etag)) return null;
        return ResponseEntity.ok().eTag(etag).body(rulesets.ruleset(sdk, version));
    }

    @PostMapping("/evaluate")
    public RulesetService.Evaluation evaluate(@AuthenticationPrincipal SdkPrincipal sdk,
            @RequestBody EvaluateRequest body) {
        Map<String, Object> context = body.context() == null ? Map.of() : body.context();
        return rulesets.evaluate(sdk, context, body.flagKeys());
    }

    /** {@code event: version} ao conectar e a cada mudança; o SDK busca o ruleset quando a versão sobe. */
    @GetMapping("/stream")
    public SseEmitter stream(@AuthenticationPrincipal SdkPrincipal sdk, HttpServletResponse response) {
        // Pede a proxies como o nginx que não segurem os eventos em buffer.
        response.setHeader("X-Accel-Buffering", "no");
        return streams.open(sdk.environmentId());
    }
}
