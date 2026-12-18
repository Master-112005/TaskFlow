package taskflow.repository;

import taskflow.model.Project;
import taskflow.model.User;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ProjectRepository extends JpaRepository<Project, Long> {

    Optional<Project> findByInviteCodeIgnoreCase(String inviteCode);

    /** createdBy is loaded in the same query (ProjectDto needs the creator's name). */
    @EntityGraph(attributePaths = "createdBy")
    List<Project> findByCreatedByOrderByCreatedAtDesc(User user);

    @EntityGraph(attributePaths = "createdBy")
    List<Project> findByCreatedByIn(Collection<User> users);

    List<Project> findByGithubToken(String githubToken);

    @Query("select p from Project p join fetch p.createdBy where p.id = :id")
    Optional<Project> findWithCreatorById(@Param("id") Long id);

    boolean existsByIdAndCreatedBy_Id(Long id, Long createdById);
}
