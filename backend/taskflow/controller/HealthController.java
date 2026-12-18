package taskflow.controller;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Public health endpoints (every other /api path needs a JWT).
 *
 * Use /api/health as Render's "Health Check Path". A Free instance spins down after
 * 15 minutes without inbound traffic; KeepAliveConfig pings this URL every 10 minutes
 * on Render (RENDER_EXTERNAL_URL) so a running instance stays awake. A sleeping app
 * cannot wake itself up, so an external pinger is still useful as a backup, or use a
 * paid always-on instance.
 */
@RestController
public class HealthController {

    @GetMapping("/api/health")
    public Map<String, String> health() {
        return Map.of("status", "up");
    }

    /** Same thing without the /api prefix, for platforms that probe the root path. */
    @GetMapping("/health")
    public Map<String, String> ping() {
        return Map.of("status", "up");
    }
}
