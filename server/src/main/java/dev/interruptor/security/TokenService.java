package dev.interruptor.security;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Consumer;
import javax.crypto.SecretKey;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.stereotype.Service;

/** Emite e confere os JWTs (HS256): o da sessão, com o papel na claim {@code roles}, e o que só lembra o navegador. */
@Service
public class TokenService {

    public record IssuedToken(String token, Instant expiresAt) {}

    /** Cada tipo de token tem o seu emissor: o que lembra o navegador não abre a API. */
    static final String SESSION_ISSUER = "interruptor";
    private static final String DEVICE_ISSUER = "interruptor-device";
    private static final Duration DEVICE_TTL = Duration.ofDays(90);

    private final JwtEncoder encoder;
    private final JwtDecoder deviceDecoder;
    private final SecurityProperties properties;

    public TokenService(JwtEncoder encoder, SecretKey jwtKey, SecurityProperties properties) {
        this.encoder = encoder;
        this.deviceDecoder = decoder(jwtKey, DEVICE_ISSUER);
        this.properties = properties;
    }

    static JwtDecoder decoder(SecretKey jwtKey, String issuer) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(jwtKey).macAlgorithm(MacAlgorithm.HS256).build();
        decoder.setJwtValidator(JwtValidators.createDefaultWithIssuer(issuer));
        return decoder;
    }

    public IssuedToken issue(String username, String role) {
        Instant expiresAt = Instant.now().plus(properties.tokenTtl());
        return new IssuedToken(sign(SESSION_ISSUER, username, expiresAt, claims -> claims.claim("roles", List.of(role))), expiresAt);
    }

    /** Lembra que este navegador já entrou na conta, para ele não esperar quando outros erram a senha dela. */
    public String issueDevice(String username) {
        return sign(DEVICE_ISSUER, username, Instant.now().plus(DEVICE_TTL), claims -> claims.id(UUID.randomUUID().toString()));
    }

    /** O navegador que já entrou nesta conta, ou vazio se o token não vale ou é de outra conta. */
    public Optional<String> deviceId(String deviceToken, String username) {
        if (deviceToken == null) return Optional.empty();
        try {
            Jwt device = deviceDecoder.decode(deviceToken);
            return username.equals(device.getSubject()) ? Optional.of(device.getId()) : Optional.empty();
        } catch (JwtException invalid) {
            return Optional.empty();
        }
    }

    private String sign(String issuer, String username, Instant expiresAt, Consumer<JwtClaimsSet.Builder> extra) {
        JwtClaimsSet.Builder claims = JwtClaimsSet.builder()
                .issuer(issuer)
                .subject(username)
                .issuedAt(Instant.now())
                .expiresAt(expiresAt);
        extra.accept(claims);
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        return encoder.encode(JwtEncoderParameters.from(header, claims.build())).getTokenValue();
    }
}
