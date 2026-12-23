package dev.interruptor.security;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "interruptor.security")
public record SecurityProperties(
        String jwtSecret, Duration tokenTtl, String adminUsername, String adminPassword, String proxySecret) {}
