package taskflow.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

/**
 * Keeps a Render Free web service from spinning down on idle.
 *
 * Render spins a Free instance down after 15 minutes without inbound HTTP
 * traffic. Render injects RENDER_EXTERNAL_URL (https://<service>.onrender.com)
 * at runtime; pinging its own public /api/health URL every 10 minutes counts as
 * inbound traffic and resets that idle timer.
 *
 * The service cannot wake itself once it is already asleep, but every deploy
 * and every restart starts it again, after which this scheduler keeps it awake.
 * Set APP_KEEPALIVE_ENABLED=false to turn it off, or KEEPALIVE_URL to ping a
 * different base URL (defaults to RENDER_EXTERNAL_URL).
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "app.keepalive.enabled", havingValue = "true", matchIfMissing = true)
public class KeepAliveConfig {

    private static final Logger log = LoggerFactory.getLogger(KeepAliveConfig.class);

    private final String baseUrl;
    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();
    private boolean loggedDisabled;

    public KeepAliveConfig(@Value("${app.keepalive.url:}") String baseUrl) {
        this.baseUrl = baseUrl == null ? "" : baseUrl.trim().replaceAll("/+$", "");
    }

    @Scheduled(fixedDelayString = "${app.keepalive.interval-ms:600000}",
               initialDelayString = "${app.keepalive.initial-delay-ms:120000}")
    public void ping() {
        if (baseUrl.isEmpty()) {
            if (!loggedDisabled) {
                log.info("Self keep-alive disabled (RENDER_EXTERNAL_URL / KEEPALIVE_URL is not set)");
                loggedDisabled = true;
            }
            return;
        }
        String target = baseUrl + "/api/health";
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(target))
                    .timeout(Duration.ofSeconds(30))
                    .header("User-Agent", "TaskFlow-KeepAlive")
                    .GET()
                    .build();
            HttpResponse<Void> response = http.send(request, HttpResponse.BodyHandlers.discarding());
            if (response.statusCode() >= 400) {
                log.warn("Keep-alive ping to {} returned HTTP {}", target, response.statusCode());
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (Exception e) {
            log.warn("Keep-alive ping to {} failed: {}", target, e.toString());
        }
    }
}
