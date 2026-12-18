package taskflow.util;

import java.time.Duration;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Predicate;

/**
 * Tiny thread-safe in-memory cache with a time-to-live per entry and a hard
 * size cap. No external dependency, so it adds nothing to build time or
 * startup time on small Render instances.
 */
public final class TtlCache<K, V> {

    private record Slot<V>(V value, long expiresAtNanos) {
    }

    private final ConcurrentHashMap<K, Slot<V>> map = new ConcurrentHashMap<>();
    private final long defaultTtlNanos;
    private final int maxSize;

    public TtlCache(Duration defaultTtl, int maxSize) {
        this.defaultTtlNanos = defaultTtl.toNanos();
        this.maxSize = Math.max(1, maxSize);
    }

    /** The cached value, or null when absent or expired. */
    public V get(K key) {
        Slot<V> slot = map.get(key);
        if (slot == null) {
            return null;
        }
        if (System.nanoTime() - slot.expiresAtNanos() >= 0) {
            map.remove(key, slot);
            return null;
        }
        return slot.value();
    }

    public void put(K key, V value) {
        put(key, value, null);
    }

    public void put(K key, V value, Duration ttl) {
        if (key == null || value == null) {
            return;
        }
        if (map.size() >= maxSize && !map.containsKey(key)) {
            makeRoom();
        }
        long ttlNanos = ttl == null ? defaultTtlNanos : ttl.toNanos();
        map.put(key, new Slot<>(value, System.nanoTime() + ttlNanos));
    }

    public void remove(K key) {
        if (key != null) {
            map.remove(key);
        }
    }

    public void removeIf(Predicate<K> predicate) {
        map.keySet().removeIf(predicate);
    }

    public void clear() {
        map.clear();
    }

    public int size() {
        return map.size();
    }

    /** Drops expired entries first; if still full, drops the ones closest to expiry. */
    private void makeRoom() {
        long now = System.nanoTime();
        map.entrySet().removeIf(e -> now - e.getValue().expiresAtNanos() >= 0);
        int excess = map.size() - maxSize + 1;
        if (excess > 0) {
            List<K> victims = map.entrySet().stream()
                    .sorted(Comparator.comparingLong((Map.Entry<K, Slot<V>> e) -> e.getValue().expiresAtNanos()))
                    .limit(excess)
                    .map(Map.Entry::getKey)
                    .toList();
            victims.forEach(map::remove);
        }
    }
}
