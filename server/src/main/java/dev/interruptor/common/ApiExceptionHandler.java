package dev.interruptor.common;

import java.sql.SQLException;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.authentication.AuthenticationServiceException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.HttpMediaTypeNotAcceptableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.web.util.DisconnectedClientHelper;
import tools.jackson.core.JacksonException;
import tools.jackson.core.exc.StreamConstraintsException;
import tools.jackson.databind.DatabindException;
import tools.jackson.databind.exc.UnrecognizedPropertyException;

/** Todos os erros da API saem como {@code application/problem+json}, com mensagens em português. */
@RestControllerAdvice
public class ApiExceptionHandler extends ResponseEntityExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);
    private static final String UNEXPECTED = "Algo deu errado no servidor. Tente de novo.";
    /** SQLSTATE de chave única repetida, igual no H2 e no PostgreSQL. */
    private static final String UNIQUE_VIOLATION = "23505";

    @ExceptionHandler(NotFoundException.class)
    ProblemDetail notFound(NotFoundException e) {
        return problem(HttpStatus.NOT_FOUND, e.getMessage());
    }

    @ExceptionHandler(ConflictException.class)
    ProblemDetail conflict(ConflictException e) {
        return problem(HttpStatus.CONFLICT, e.getMessage());
    }

    @ExceptionHandler(BadRequestException.class)
    ProblemDetail badRequest(BadRequestException e) {
        return problem(HttpStatus.BAD_REQUEST, e.getMessage());
    }

    @ExceptionHandler(UnauthorizedException.class)
    ProblemDetail unauthorized(UnauthorizedException e) {
        return problem(HttpStatus.UNAUTHORIZED, e.getMessage());
    }

    @ExceptionHandler(AuthenticationException.class)
    ProblemDetail authentication(AuthenticationException e) {
        return problem(HttpStatus.UNAUTHORIZED, "Usuário ou senha inválidos.");
    }

    @ExceptionHandler(TooManyAttemptsException.class)
    ResponseEntity<ProblemDetail> tooManyAttempts(TooManyAttemptsException e) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, String.valueOf(Math.ceilDiv(e.retryAfter().toMillis(), 1000)))
                .body(problem(HttpStatus.TOO_MANY_REQUESTS, e.getMessage()));
    }

    /** Duas criações iguais ao mesmo tempo passam pela checagem, e só o banco percebe a segunda. */
    @ExceptionHandler(DataIntegrityViolationException.class)
    ProblemDetail dataIntegrity(DataIntegrityViolationException e) {
        boolean duplicate = e.getMostSpecificCause() instanceof SQLException sql && UNIQUE_VIOLATION.equals(sql.getSQLState());
        return duplicate
                ? problem(HttpStatus.CONFLICT, "Já existe um registro com este nome ou chave.")
                : problem(HttpStatus.BAD_REQUEST, "Algum valor não pode ser guardado. Confira os tamanhos e os caracteres especiais.");
    }

    /** Não conseguiu a vez no banco (espera longa demais ou deadlock): nada foi gravado. */
    @ExceptionHandler(ConcurrencyFailureException.class)
    ProblemDetail concurrency(ConcurrencyFailureException e) {
        return problem(HttpStatus.CONFLICT, "Outra mudança estava em andamento. Tente de novo.");
    }

    /** O Spring Security trata o banco fora do ar como erro de autenticação, mas a senha não tem culpa. */
    @ExceptionHandler({Exception.class, AuthenticationServiceException.class})
    ResponseEntity<ProblemDetail> unexpected(Exception e) {
        // Quem saiu no meio da resposta (um stream fechado, por exemplo) não tem a quem responder.
        if (DisconnectedClientHelper.isClientDisconnectedException(e)) return null;
        log.error("Erro inesperado", e);
        return ResponseEntity.internalServerError().body(problem(HttpStatus.INTERNAL_SERVER_ERROR, UNEXPECTED));
    }

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        String detail = ex.getBindingResult().getFieldErrors().stream()
                .map(error -> error.getField() + ": " + error.getDefaultMessage())
                .sorted()
                .collect(Collectors.joining("; "));
        return ResponseEntity.badRequest().body(problem(HttpStatus.BAD_REQUEST, detail));
    }

    /** Os erros do próprio Spring MVC chegam em inglês e trocam de texto aqui. */
    @Override
    protected ResponseEntity<Object> handleExceptionInternal(
            Exception ex, Object body, HttpHeaders headers, HttpStatusCode statusCode, WebRequest request) {
        if (DisconnectedClientHelper.isClientDisconnectedException(ex)) return null;
        if (statusCode.is5xxServerError()) log.error("Erro inesperado", ex);
        ProblemDetail problem = problem(HttpStatus.valueOf(statusCode.value()), describe(ex, statusCode));
        return super.handleExceptionInternal(ex, problem, headers, statusCode, request);
    }

    private static String describe(Exception ex, HttpStatusCode status) {
        return switch (ex) {
            case HttpMessageNotReadableException e -> unreadable(e.getCause());
            case MethodArgumentTypeMismatchException e -> "Valor inválido para o parâmetro " + e.getName() + ".";
            case NoResourceFoundException e -> "Não existe nada neste endereço.";
            case HttpRequestMethodNotSupportedException e -> "Este endereço não aceita " + e.getMethod() + ".";
            case HttpMediaTypeNotSupportedException e -> "Envie o corpo como application/json.";
            case HttpMediaTypeNotAcceptableException e -> "Este endereço só responde em JSON.";
            default -> genericDetail(status);
        };
    }

    static String genericDetail(HttpStatusCode status) {
        return status.is4xxClientError() ? "Pedido inválido. Confira o endereço e os dados enviados." : UNEXPECTED;
    }

    private static String unreadable(Throwable cause) {
        if (cause instanceof StreamConstraintsException) return "O corpo passa do limite de 1 MB ou tem níveis demais.";
        if (cause instanceof UnrecognizedPropertyException e) return "Campo desconhecido: " + path(e) + ".";
        if (cause instanceof DatabindException e && !e.getPath().isEmpty()) return "Valor inválido para o campo " + path(e) + ".";
        return "O corpo precisa ser um JSON válido, no formato deste endereço.";
    }

    /** Caminho até o campo com erro, por exemplo {@code rules[0].values}. */
    private static String path(JacksonException e) {
        StringBuilder path = new StringBuilder();
        for (JacksonException.Reference step : e.getPath()) {
            if (step.getPropertyName() == null) path.append('[').append(step.getIndex()).append(']');
            else path.append(path.isEmpty() ? "" : ".").append(step.getPropertyName());
        }
        return path.toString();
    }

    public static ProblemDetail problem(HttpStatus status, String detail) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setTitle(title(status));
        return problem;
    }

    public static String title(HttpStatus status) {
        return switch (status) {
            case UNAUTHORIZED -> "Não autenticado";
            case FORBIDDEN -> "Acesso negado";
            case NOT_FOUND -> "Não encontrado";
            case METHOD_NOT_ALLOWED -> "Método não aceito";
            case NOT_ACCEPTABLE, UNSUPPORTED_MEDIA_TYPE -> "Formato não aceito";
            case CONFLICT -> "Conflito";
            case TOO_MANY_REQUESTS -> "Tentativas demais";
            default -> status.is4xxClientError() ? "Pedido inválido" : "Erro interno";
        };
    }
}
