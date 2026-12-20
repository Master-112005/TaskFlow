package taskflow.repository;

import taskflow.model.JoinRequest;
import taskflow.model.JoinStatus;
import taskflow.model.Project;
import taskflow.model.User;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface JoinRequestRepository extends JpaRepository<JoinRequest, Long> {

    Optional<JoinRequest> findByProjectAndUserAndStatus(Project project, User user, JoinStatus status);

    @EntityGraph(attributePaths = {"project", "user"})
    List<JoinRequest> findByProjectAndStatusOrderByRequestedAtAsc(Project project, JoinStatus status);

    @EntityGraph(attributePaths = {"project", "user"})
    List<JoinRequest> findByProjectInAndStatusOrderByRequestedAtAsc(Collection<Project> projects, JoinStatus status);

    List<JoinRequest> findByUserOrderByRequestedAtDesc(User user);

    /** Bulk removal when a project is deleted (one statement instead of row-by-row deletes). */
    @Modifying
    @Query("delete from JoinRequest r where r.project.id = :projectId")
    int deleteAllByProjectId(@Param("projectId") Long projectId);
}
