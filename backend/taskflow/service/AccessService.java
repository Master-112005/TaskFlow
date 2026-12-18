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

    /** Creator (admin) and joined members may open a project. Loads the project with its creator. */
    public Project requireAccess(long projectId, User user) {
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
     * returns a lazy reference instead of loading the project, and repeated
     * checks within 30 seconds cost no database query at all.
     */
    public Project requireAccessRef(long projectId, User user) {
        String key = cacheKey(projectId, user.getId());
        if (accessCache.get(key) == null) {
            boolean allowed = projects.existsByIdAndCreatedBy_Id(projectId, user.getId())
                    || members.existsByProject_IdAndUser_Id(projectId, user.getId());
            if (!allowed) {
                if (!projects.existsById(projectId)) {
                    throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found");
                }
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have access to this project");
            }
            accessCache.put(key, Boolean.TRUE);
        }
        return projects.getReferenceById(projectId);
    }

    /** Call when a member is removed so they lose access immediately. */
    public void evictAccess(long projectId, long userId) {
        accessCache.remove(cacheKey(projectId, userId));
    }

    /** Call when a project is deleted. */
    public void evictProject(long projectId) {
        String prefix = projectId + ":";
        accessCache.removeIf(k -> k.startsWith(prefix));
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
