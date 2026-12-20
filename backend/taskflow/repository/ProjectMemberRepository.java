package taskflow.repository;

import taskflow.model.Project;
import taskflow.model.ProjectMember;
import taskflow.model.User;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ProjectMemberRepository extends JpaRepository<ProjectMember, Long> {

    boolean existsByProjectAndUser(Project project, User user);

    /** Id-based check: no entity has to be loaded first. */
    boolean existsByProject_IdAndUser_Id(Long projectId, Long userId);

    /** User is loaded in the same query (role checks never trigger a lazy load). */
    @EntityGraph(attributePaths = "user")
    Optional<ProjectMember> findByProjectAndUser(Project project, User user);

    /** Bulk removal when a project is deleted (one statement instead of row-by-row deletes). */
    @Modifying
    @Query("delete from ProjectMember m where m.project.id = :projectId")
    int deleteAllByProjectId(@Param("projectId") Long projectId);

    /** Joined projects together with each project's creator (no per-row lazy loads). */
    @EntityGraph(attributePaths = {"project", "project.createdBy"})
    List<ProjectMember> findByUserOrderByJoinedAtDesc(User user);

    /** Members with their user loaded in the same query. */
    @EntityGraph(attributePaths = "user")
    List<ProjectMember> findByProject(Project project);

    @EntityGraph(attributePaths = "user")
    List<ProjectMember> findByProjectIn(Collection<Project> projects);

    long countByProject(Project project);

    /** Rows of [projectId, memberCount] for many projects in ONE query. */
    @Query("select m.project.id, count(m) from ProjectMember m where m.project.id in :projectIds group by m.project.id")
    List<Object[]> countByProjectIds(@Param("projectIds") Collection<Long> projectIds);
}
