package taskflow.repository;

import taskflow.model.Message;
import taskflow.model.Project;
import taskflow.model.User;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface MessageRepository extends JpaRepository<Message, Long> {

    /** Public project chat (recipient is null). The sender is loaded in the same query. */
    @EntityGraph(attributePaths = "sender")
    List<Message> findTop100ByProjectAndRecipientIsNullOrderByIdDesc(Project project);

    @EntityGraph(attributePaths = "sender")
    List<Message> findTop100ByProjectAndRecipientIsNullAndIdGreaterThanOrderByIdAsc(Project project, Long id);

    /** Newest messages of a private 1-to-1 chat (newest first; the caller reverses). */
    @Query("""
            select m from Message m join fetch m.sender
            where m.project = :project
              and ((m.sender = :me and m.recipient = :other) or (m.sender = :other and m.recipient = :me))
            order by m.id desc
            """)
    List<Message> findLatestDirectMessages(@Param("project") Project project,
                                           @Param("me") User me,
                                           @Param("other") User other,
                                           Pageable pageable);

    /** Only the private messages newer than {@code after} (used by polling). */
    @Query("""
            select m from Message m join fetch m.sender
            where m.project = :project
              and m.id > :after
              and ((m.sender = :me and m.recipient = :other) or (m.sender = :other and m.recipient = :me))
            order by m.id asc
            """)
    List<Message> findDirectMessagesAfter(@Param("project") Project project,
                                          @Param("me") User me,
                                          @Param("other") User other,
                                          @Param("after") Long after);

    /** Bulk removal when a project is deleted (one statement instead of row-by-row deletes). */
    @Modifying
    @Query("delete from Message m where m.project.id = :projectId")
    int deleteAllByProjectId(@Param("projectId") Long projectId);
}
