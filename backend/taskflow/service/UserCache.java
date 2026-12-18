package taskflow.service;

import taskflow.model.User;
import taskflow.repository.UserRepository;
import taskflow.util.TtlCache;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Optional;

/**
 * Short-lived cache of users by e-mail. Every authenticated request needs the
 * user (JWT filter + controller), and the chat polls every few seconds, so this
 * removes almost all of those database round trips.
 *
 * Rules that keep it correct:
 *  - cached objects are treated as READ-ONLY; code that changes a user loads a
 *    fresh copy from the database (AccessService.requireFreshUser) and calls
 *    evict() after saving;
 *  - entries also expire on their own after one minute.
 */
@Component
public class UserCache {

    private final UserRepository users;
    private final TtlCache<String, User> cache = new TtlCache<>(Duration.ofSeconds(60), 2000);

    public UserCache(UserRepository users) {
        this.users = users;
    }

    public Optional<User> findByEmail(String email) {
        if (email == null) {
            return Optional.empty();
        }
        User hit = cache.get(email);
        if (hit != null) {
            return Optional.of(hit);
        }
        Optional<User> loaded = users.findByEmail(email);
        loaded.ifPresent(u -> cache.put(email, u));
        return loaded;
    }

    public void evict(String email) {
        cache.remove(email);
    }
}
