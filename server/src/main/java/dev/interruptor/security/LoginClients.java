package dev.interruptor.security;

import dev.interruptor.security.LoginLimit.Client;
import jakarta.servlet.http.HttpServletRequest;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Optional;
import org.springframework.stereotype.Component;

/** Descobre de onde vem um login, sem acreditar em cabeçalho que qualquer um pode escrever. */
@Component
class LoginClients {

    private final TokenService tokens;
    private final byte[] proxySecret;

    LoginClients(TokenService tokens, SecurityProperties properties) {
        this.tokens = tokens;
        String secret = properties.proxySecret() == null ? "" : properties.proxySecret().strip();
        this.proxySecret = secret.getBytes(StandardCharsets.UTF_8);
    }

    Client of(HttpServletRequest request, String username, String deviceToken) {
        return tokens.deviceId(deviceToken, username)
                .map(id -> new Client(id, true))
                .orElseGet(() -> new Client(address(request), false));
    }

    /** No login pelo painel a conexão vem do painel, e só ele sabe o endereço da pessoa. */
    private String address(HttpServletRequest request) {
        Optional<String> informed = isDashboard(request)
                ? network(request.getHeader("X-Interruptor-Client-Address"))
                : Optional.empty();
        return informed.or(() -> network(request.getRemoteAddr())).orElse("desconhecido");
    }

    private boolean isDashboard(HttpServletRequest request) {
        String secret = request.getHeader("X-Interruptor-Proxy-Secret");
        return proxySecret.length > 0 && secret != null
                && MessageDigest.isEqual(proxySecret, secret.getBytes(StandardCharsets.UTF_8));
    }

    /**
     * O mesmo texto para o mesmo lugar: loopback é um só, IPv4 escrito como IPv6 é IPv4, e do IPv6 vale a rede /64,
     * que é o que uma casa recebe. Vazio se não for um endereço.
     */
    static Optional<String> network(String address) {
        if (address == null) return Optional.empty();
        try {
            // Entre colchetes o Java só aceita endereço: um nome viraria consulta ao DNS.
            InetAddress parsed = InetAddress.getByName("[" + (address.contains(":") ? address : "::ffff:" + address) + "]");
            if (parsed.isLoopbackAddress()) return Optional.of("loopback");
            return Optional.of(parsed instanceof Inet4Address
                    ? parsed.getHostAddress()
                    : HexFormat.of().formatHex(parsed.getAddress(), 0, 8));
        } catch (UnknownHostException notAnAddress) {
            return Optional.empty();
        }
    }
}
