package taskflow.service;

import taskflow.model.Project;
import taskflow.model.User;
import taskflow.repository.ProjectMemberRepository;
import taskflow.repository.ProjectRepository;
import taskflow.repository.UserRepository;
import taskflow.util.TtlCache;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;

/**
 * Small helper used by the controllers to resolve the logged-in user
 * and to check who may open a project.
 */
@Service
public class AccessService {

    private final UserRepository users;
    private final UserCache userCache;
    private final ProjectRepository projects;
    private final ProjectMemberRepository members;

    /** "projectId:userId" -> TRUE for recently verified members (positive results only). */
    private final TtlCache<String, Boolean> accessCache = new TtlCache<>(Duration.ofSeconds(30), 10_000);

    /**
     * Project + creator, cached for a short time. Project reads (chat polling,
     * panel loads, issue/PR pages) all need this row; caching it removes one
     * database round trip from almost every project request. Entries are
     * READ-ONLY: code that changes a project loads a fresh copy through
     * requireFreshAccess() and calls evictProject() after saving.
     */
    private final TtlCache<Long, Project> projectCache = new TtlCache<>(Duration.ofSeconds(30), 2_000);

    public AccessService(UserRepository users, UserCache userCache,
                         ProjectRepository projects, ProjectMemberRepository members) {
        this.users = users;
        this.userCache = userCache;
        this.projects = projects;
        this.members = members;
    }

    /** Signed-in user, served from a short-lived cache. Treat the result as READ-ONLY. */
    public User requireUser(Authentication auth) {
        if (auth == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Not signed in");
        }
        return userCache.findByEmail(auth.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));
    }

    /**
     * Signed-in user loaded straight from the database. Use this when the
     * caller is going to MODIFY and save the user, then call evictUser().
     */
    public User requireFreshUser(Authentication auth) {
        if (auth == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Not signed in");
        }
        return users.findByEmail(auth.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));
    }

    public void evictUser(String email) {
        userCache.evict(email);
    }

    public void requireAdmin(User user) {
        if (user.getUserType() != taskflow.model.UserType.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only admins, leads and managers can do this");
        }
    }

    /** Creator (admin) and joined members may open a project. The project comes from a short cache. */
    public Project requireAccess(long projectId, User user) {
        Project project = loadProject(projectId);
        boolean creator = project.getCreatedBy().getId().equals(user.getId());
        if (!creator && !isMember(projectId, user.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have access to this project");
        }
        return project;
    }

    /**
     * Same permission check as requireAccess() but always loads a FRESH project
     * from the database. Use this when the caller is going to modify and save the
     * project, then call evictProject() so the cached copy is dropped.
     */
    public Project requireFreshAccess(long projectId, User user) {
        Project project = projects.findWithCreatorById(projectId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found"));
        boolean creator = project.getCreatedBy().getId().equals(user.getId());
        if (!creator && !isMember(projectId, user.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have access to this project");
        }
        return project;
    }

    /**
     * Same permission check as requireAccess() but for hot paths (chat polling):
     * uses the cached project and cached membership checks, so repeated polls
     * cost no database query for access control at all.
     */
    public Project requireAccessRef(long projectId, User user) {
        Project project = loadProject(projectId);
        boolean creator = project.getCreatedBy().getId().equals(user.getId());
        if (!creator && !isMember(projectId, user.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have access to this project");
        }
        return project;
    }

    /** Call when a member is removed so they lose access immediately. */
    public void evictAccess(long projectId, long userId) {
        accessCache.remove(cacheKey(projectId, userId));
    }

    /** Call when a project is deleted or changed so cached copies are dropped. */
    public void evictProject(long projectId) {
        projectCache.remove(projectId);
        String prefix = projectId + ":";
        accessCache.removeIf(k -> k.startsWith(prefix));
    }

    private Project loadProject(long projectId) {
        Project cached = projectCache.get(projectId);
        if (cached != null) {
            return cached;
        }
        Project loaded = projects.findWithCreatorById(projectId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found"));
        projectCache.put(projectId, loaded);
        return loaded;
    }

    private boolean isMember(long projectId, long userId) {
        String key = cacheKey(projectId, userId);
        if (accessCache.get(key) != null) {
            return true;
        }
        if (members.existsByProject_IdAndUser_Id(projectId, userId)) {
            accessCache.put(key, Boolean.TRUE);
            return true;
        }
        return false;
    }

    private static String cacheKey(long projectId, long userId) {
        return projectId + ":" + userId;
    }
}
