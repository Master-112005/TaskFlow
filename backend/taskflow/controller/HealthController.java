package taskflow.controller;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Public health endpoints (every other /api path needs a JWT).
 *
 * Use /api/health as Render's "Health Check Path". To stop a free-tier service from
 * going to sleep, point an external pinger (UptimeRobot, cron-job.org, ...) at the
 * public URL of /api/health every 5 minutes — a task inside the sleeping app cannot
 * wake itself up.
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
